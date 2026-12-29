import {
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import type { ShipmentDto } from '@mr/contracts';
import {
  type AuthUser,
  CurrentUser,
  RequireVerifiedEmail,
  SessionGuard,
} from '../../identity/index.js';
import { ShipmentService } from '../application/shipment.service.js';

const ShipmentId = () =>
  Param('id', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND }));

/** What a seller does with a package. Tracking comes with each order (`GET /orders/:id`). */
@ApiTags('shipping')
@ApiCookieAuth()
@Controller({ path: 'shipments', version: '1' })
@UseGuards(SessionGuard)
export class ShipmentsController {
  constructor(private readonly shipments: ShipmentService) {}

  @Post(':id/label')
  @HttpCode(200)
  @RequireVerifiedEmail()
  @ApiProduces('application/pdf')
  @ApiOperation({ summary: 'Print the label of a package of mine (PDF, 100 × 150 mm)' })
  async label(
    @CurrentUser() user: AuthUser,
    @ShipmentId() shipmentId: string,
  ): Promise<StreamableFile> {
    const { pdf, filename } = await this.shipments.label(user.id, shipmentId);
    return new StreamableFile(pdf, {
      type: 'application/pdf',
      disposition: `attachment; filename="${filename}"`,
    });
  }

  @Post(':id/dispatch')
  @HttpCode(200)
  @RequireVerifiedEmail()
  @ApiOperation({ summary: 'Hand a package of mine over to the (simulated) carrier' })
  dispatch(@CurrentUser() user: AuthUser, @ShipmentId() shipmentId: string): Promise<ShipmentDto> {
    return this.shipments.dispatch(user.id, shipmentId);
  }
}
