import { CallHandler, ExecutionContext, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { ClockService } from './clock.service';
export declare const CLIENT_TIME_HEADER = "x-client-time";
export declare class ClockSkewInterceptor implements NestInterceptor {
    private readonly clock;
    constructor(clock: ClockService);
    intercept(context: ExecutionContext, next: CallHandler): Observable<unknown>;
}
export declare function isExemptPath(path: string): boolean;
