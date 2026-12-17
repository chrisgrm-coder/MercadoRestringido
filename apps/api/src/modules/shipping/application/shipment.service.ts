import { randomInt } from 'node:crypto';
import {
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleInit,
} from '@nestjs/common';
import type { AddressDto, ShipmentDto, ShipmentStatus, ShipmentStep } from '@mr/contracts';
import type { Shipment, ShipmentEvent } from '@mr/db';
import { ENV, type Env } from '../../../config/env.js';
import { Clock } from '../../../shared/clock/clock.js';
import { CLOCK_ADVANCED } from '../../../shared/clock/sim-clock.service.js';
import type { Tx } from '../../../shared/events/domain-event.js';
import { EventBus } from '../../../shared/events/event-bus.service.js';
import { OutboxService } from '../../../shared/events/outbox.service.js';
import { DomainProblem } from '../../../shared/http/problem-details.filter.js';
import { PgBossService } from '../../../shared/jobs/pg-boss.service.js';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import { endOfBusinessDay, type ShippingZone } from '../../../shared/site/colombia.js';
import {
  deliveryEstimate,
  DISPATCH_GRACE_BUSINESS_DAYS,
  dispatchGivenUpAt,
  HANDLING_BUSINESS_DAYS,
  TRANSIT_BUSINESS_DAYS,
} from '../../../shared/site/shipping.js';
import { IdentityReader } from '../../identity/index.js';
import { isLate, planItinerary, STATUS_OF_STEP } from '../domain/shipment.js';
import { renderLabel } from '../infrastructure/label-pdf.js';
import { SHIPMENT_UPDATED, type ShipmentUpdatedPayload } from './shipping-events.js';

const CARRIER_QUEUE = 'shipping.move-packages';
const BATCH = 50;
const DAY_MS = 86_400_000;

export type ShipmentItem = ShipmentDto['items'][number];
/** An address as purchases keep it: a copy, whatever happens to the original. */
export type AddressSnapshot = Omit<AddressDto, 'id' | 'isDefaultShipping'>;

export interface NewShipment {
  packId: string;
  purchaseId: string;
  buyerId: string;
  sellerId: string;
  zone: ShippingZone;
  destination: AddressSnapshot;
  items: ShipmentItem[];
}

/**
 * Packages: one per paid pack, created by ordering in the transaction that marks it paid.
 *
 * The seller prints the label and hands the package over; from there the simulated carrier
 * moves it by itself, following the plan of `planItinerary`. A sweep runs every minute
 * (pg-boss cron) and right after the simulated clock moves, and records every step that is
 * already due with the time it was planned for, so jumping a week ahead leaves the same
 * tracking as living through it. Every change runs under a row lock and emits
 * `shipping.shipment_updated`.
 */
@Injectable()
export class ShipmentService implements OnModuleInit, OnApplicationBootstrap {
  static readonly CLOCK_HANDLER = 'shipping.move_packages_on_clock';
  private readonly logger = new Logger(ShipmentService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly outbox: OutboxService,
    private readonly identity: IdentityReader,
    private readonly bus: EventBus,
    private readonly pgBoss: PgBossService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  onModuleInit(): void {
    // The sweep uses its own transactions; the delivery transaction only records the event.
    this.bus.subscribe(CLOCK_ADVANCED, ShipmentService.CLOCK_HANDLER, async () => {
      await this.movePackages();
    });
  }

  async onApplicationBootstrap(): Promise<void> {
    if (!this.env.RUN_WORKERS) return;
    const { boss } = this.pgBoss;
    await boss.createQueue(CARRIER_QUEUE);
    await boss.schedule(CARRIER_QUEUE, '* * * * *');
    await boss.work(CARRIER_QUEUE, async () => {
      const moved = await this.movePackages();
      if (moved > 0) this.logger.log(`The carrier moved ${moved} package(s)`);
    });
  }

  /** Opens the package of a pack that was just paid, in the caller's transaction. */
  async create(tx: Tx, input: NewShipment): Promise<void> {
    const now = this.clock.now();
    const origin = (await this.identity.defaultAddresses([input.sellerId])).get(input.sellerId);
    await tx.shipment.create({
      data: {
        ...input,
        status: 'handling',
        step: 'ready_to_print',
        trackingNumber: newTrackingNumber(),
        ...(origin ? { origin } : {}),
        handlingDeadline: endOfBusinessDay(now, HANDLING_BUSINESS_DAYS),
        estimatedDelivery: deliveryEstimate(now, input.zone),
        createdAt: now,
        events: { create: { step: 'ready_to_print', at: now } },
      },
    });
  }

  /** The shipments of these packs. The caller checks who may see each pack. */
  async byPack(packIds: readonly string[]): Promise<Map<string, ShipmentDto>> {
    const rows = await this.prisma.client.shipment.findMany({
      where: { packId: { in: [...new Set(packIds)] } },
      include: { events: { orderBy: { at: 'asc' } } },
    });
    const now = this.clock.now();
    return new Map(rows.map((row) => [row.packId, toDto(row, now)]));
  }

  /** Latest packs of a buyer or seller whose package is in one of these statuses. */
  async recentPacks(
    userId: string,
    role: 'buyer' | 'seller',
    statuses: ShipmentStatus[],
    limit: number,
  ): Promise<string[]> {
    const rows = await this.prisma.client.shipment.findMany({
      where: {
        ...(role === 'buyer' ? { buyerId: userId } : { sellerId: userId }),
        status: { in: statuses },
      },
      select: { packId: true },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
    return rows.map((row) => row.packId);
  }

  /** Orders whose package nobody dispatched, long past its deadline; the oldest first. */
  async givenUpOrders(limit: number): Promise<string[]> {
    const now = this.clock.now();
    const rows = await this.prisma.client.shipment.findMany({
      where: {
        status: { in: ['handling', 'ready_to_ship'] },
        // Business days last at least this long; the exact day is checked below.
        handlingDeadline: { lte: new Date(now.getTime() - DISPATCH_GRACE_BUSINESS_DAYS * DAY_MS) },
      },
      select: { handlingDeadline: true, items: true },
      orderBy: { handlingDeadline: 'asc' },
      take: limit,
    });
    return rows
      .filter((row) => dispatchGivenUpAt(row.handlingDeadline) <= now)
      .flatMap((row) => (row.items as ShipmentItem[]).map((item) => item.orderId));
  }

  /**
   * Takes a cancelled sale out of its package; an empty package is cancelled. Refused once the
   * seller handed it over. The row lock makes dispatching wait, so it is one or the other.
   */
  async removeOrder(tx: Tx, packId: string, orderId: string): Promise<void> {
    const [row] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM shipping.shipments WHERE pack_id = ${packId}::uuid FOR UPDATE`;
    if (!row) return;
    const shipment = await tx.shipment.findUniqueOrThrow({ where: { id: row.id } });
    if (shipment.dispatchedAt) {
      throw new DomainProblem(
        HttpStatus.CONFLICT,
        'order_already_shipped',
        'The package is already with the carrier: this order can no longer be cancelled.',
      );
    }
    const items = (shipment.items as ShipmentItem[]).filter((item) => item.orderId !== orderId);
    if (items.length > 0) {
      await tx.shipment.update({ where: { id: row.id }, data: { items } });
    } else {
      await this.moveTo(tx, shipment, 'cancelled', this.clock.now());
    }
  }

  /** The label as a PDF, for its seller. Printing it again is fine until it ships. */
  async label(sellerId: string, shipmentId: string): Promise<{ pdf: Buffer; filename: string }> {
    const shipment = await this.prisma.client.$transaction(async (tx) => {
      const row = await this.lockMine(tx, sellerId, shipmentId);
      if (row.status !== 'handling' && row.status !== 'ready_to_ship') {
        throw new DomainProblem(
          HttpStatus.CONFLICT,
          'label_not_available',
          'The label can be printed only before the package ships.',
        );
      }
      if (row.status === 'handling') {
        await this.moveTo(tx, row, 'label_printed', this.clock.now());
      }
      return row;
    });
    const seller = await this.identity.contact(sellerId);
    const pdf = await renderLabel(this.env.SITE_LOCALE, {
      trackingNumber: shipment.trackingNumber,
      sellerNickname: seller?.nickname ?? 'USER',
      origin: shipment.origin as AddressSnapshot | null,
      destination: shipment.destination as unknown as AddressSnapshot,
      items: shipment.items as ShipmentItem[],
      handlingDeadline: shipment.handlingDeadline,
    });
    return { pdf, filename: `etiqueta-${shipment.trackingNumber}.pdf` };
  }

  /** The seller handed the package over. Doing it twice changes nothing. */
  async dispatch(sellerId: string, shipmentId: string): Promise<ShipmentDto> {
    await this.prisma.client.$transaction(async (tx) => {
      const row = await this.lockMine(tx, sellerId, shipmentId);
      if (row.dispatchedAt) return;
      if (row.status !== 'ready_to_ship') {
        throw new DomainProblem(
          HttpStatus.CONFLICT,
          row.status === 'cancelled' ? 'shipment_cancelled' : 'label_not_printed',
          row.status === 'cancelled'
            ? 'This shipment was cancelled: do not send the package.'
            : 'Print the label before handing the package over.',
        );
      }
      const now = this.clock.now();
      const zone = row.zone as ShippingZone;
      const plan = planItinerary({ dispatchedAt: now, zone, trackingNumber: row.trackingNumber });
      const dispatched = await tx.shipment.update({
        where: { id: row.id },
        data: {
          dispatchedAt: now,
          estimatedDelivery: endOfBusinessDay(now, TRANSIT_BUSINESS_DAYS[zone]),
          nextEventAt: plan[1]!.at,
        },
      });
      await this.moveTo(tx, dispatched, 'picked_up', now);
    });
    const row = await this.prisma.client.shipment.findUniqueOrThrow({
      where: { id: shipmentId },
      include: { events: { orderBy: { at: 'asc' } } },
    });
    return toDto(row, this.clock.now());
  }

  /** Records every carrier step that is due. Returns how many packages moved. */
  async movePackages(): Promise<number> {
    let total = 0;
    for (;;) {
      const now = this.clock.now();
      const moved = await this.prisma.client.$transaction(async (tx) => {
        const due = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM shipping.shipments
           WHERE status = 'shipped' AND next_event_at <= ${now}
           ORDER BY next_event_at
           LIMIT ${BATCH}
             FOR UPDATE SKIP LOCKED`;
        for (const { id } of due) await this.catchUp(tx, id, now);
        return due.length;
      });
      total += moved;
      if (moved < BATCH) return total;
    }
  }

  /** Brings one locked package up to date with its plan. */
  private async catchUp(tx: Tx, id: string, now: Date): Promise<void> {
    const { events, ...shipment } = await tx.shipment.findUniqueOrThrow({
      where: { id },
      include: { events: { select: { step: true } } },
    });
    const done = new Set(events.map((event) => event.step));
    const left = planItinerary({
      dispatchedAt: shipment.dispatchedAt!,
      zone: shipment.zone as ShippingZone,
      trackingNumber: shipment.trackingNumber,
    }).filter(({ step }) => !done.has(step));
    for (const { step, at } of left.filter((planned) => planned.at <= now)) {
      await this.moveTo(tx, shipment, step, at);
    }
    await tx.shipment.update({
      where: { id },
      data: { nextEventAt: left.find((planned) => planned.at > now)?.at ?? null },
    });
  }

  private async moveTo(tx: Tx, shipment: Shipment, step: ShipmentStep, at: Date): Promise<void> {
    const status = STATUS_OF_STEP[step];
    await tx.shipment.update({
      where: { id: shipment.id },
      data: {
        status,
        step,
        ...(step === 'delivered' ? { deliveredAt: at } : {}),
        events: { create: { step, at } },
      },
    });
    await this.outbox.append<ShipmentUpdatedPayload>(tx, {
      type: SHIPMENT_UPDATED,
      aggregate: `shipment:${shipment.id}`,
      payload: {
        shipmentId: shipment.id,
        packId: shipment.packId,
        purchaseId: shipment.purchaseId,
        buyerId: shipment.buyerId,
        sellerId: shipment.sellerId,
        status,
        step,
        at: at.toISOString(),
        trackingNumber: shipment.trackingNumber,
        estimatedDelivery: shipment.estimatedDelivery.toISOString(),
        items: shipment.items as ShipmentItem[],
      },
    });
  }

  /** Someone else's shipment answers 404, like one that does not exist. */
  private async lockMine(tx: Tx, sellerId: string, shipmentId: string): Promise<Shipment> {
    const [row] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM shipping.shipments
       WHERE id = ${shipmentId}::uuid AND seller_id = ${sellerId} FOR UPDATE`;
    if (!row) {
      throw new DomainProblem(HttpStatus.NOT_FOUND, 'shipment_not_found', 'Shipment not found.');
    }
    return tx.shipment.findUniqueOrThrow({ where: { id: row.id } });
  }
}

/** Ten random digits; the unique index refuses the (very unlikely) repeated one. */
function newTrackingNumber(): string {
  return `MR${String(randomInt(1_000_000_000, 10_000_000_000))}`;
}

function toDto(row: Shipment & { events: ShipmentEvent[] }, now: Date): ShipmentDto {
  return {
    id: row.id,
    packId: row.packId,
    status: row.status as ShipmentStatus,
    step: row.step as ShipmentStep,
    trackingNumber: row.trackingNumber,
    handlingDeadline: row.handlingDeadline.toISOString(),
    late: isLate(row, now),
    estimatedDelivery: row.estimatedDelivery.toISOString(),
    dispatchedAt: row.dispatchedAt?.toISOString() ?? null,
    deliveredAt: row.deliveredAt?.toISOString() ?? null,
    items: row.items as ShipmentItem[],
    events: row.events.map((event) => ({
      step: event.step as ShipmentStep,
      at: event.at.toISOString(),
    })),
  };
}
