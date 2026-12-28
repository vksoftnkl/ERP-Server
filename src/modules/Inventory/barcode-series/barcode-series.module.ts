import { Module } from '@nestjs/common';
import { BarcodeSeriesService } from './barcode-series.service';

/** The counter of the barcodes made at print. App Settings keeps it in step; Sticker Printing takes numbers from it. */
@Module({ providers: [BarcodeSeriesService], exports: [BarcodeSeriesService] })
export class BarcodeSeriesModule {}
