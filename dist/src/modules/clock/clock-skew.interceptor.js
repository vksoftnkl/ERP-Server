"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ClockSkewInterceptor = exports.CLIENT_TIME_HEADER = void 0;
exports.isExemptPath = isExemptPath;
const common_1 = require("@nestjs/common");
const rxjs_1 = require("rxjs");
const operators_1 = require("rxjs/operators");
const clock_service_1 = require("./clock.service");
exports.CLIENT_TIME_HEADER = 'x-client-time';
const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const EXEMPT_ROOTS = new Set(['auth', 'clock']);
let ClockSkewInterceptor = class ClockSkewInterceptor {
    clock;
    constructor(clock) {
        this.clock = clock;
    }
    intercept(context, next) {
        if (context.getType() !== 'http') {
            return next.handle();
        }
        const request = context.switchToHttp().getRequest();
        const method = (request.method ?? 'GET').toUpperCase();
        const path = request.path ?? request.url ?? '';
        if (!WRITE_METHODS.has(method) || isExemptPath(path)) {
            return next.handle();
        }
        const header = request.headers?.[exports.CLIENT_TIME_HEADER];
        const pcTime = Array.isArray(header) ? header[0] : header;
        return (0, rxjs_1.from)(this.clock.judgePcTime({ pcTime: pcTime ?? null, at: 'SAVE', route: `${method} ${path}` })).pipe((0, operators_1.mergeMap)(() => next.handle()), (0, operators_1.finalize)(() => {
            void this.clock.raiseMark('SAVE');
        }));
    }
};
exports.ClockSkewInterceptor = ClockSkewInterceptor;
exports.ClockSkewInterceptor = ClockSkewInterceptor = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [clock_service_1.ClockService])
], ClockSkewInterceptor);
function isExemptPath(path) {
    const segments = path.split('?')[0].split('/').filter(Boolean);
    let i = 0;
    if (segments[i] === 'api') {
        i += 1;
    }
    if (segments[i] && /^v\d+$/i.test(segments[i])) {
        i += 1;
    }
    return EXEMPT_ROOTS.has((segments[i] ?? '').toLowerCase());
}
//# sourceMappingURL=clock-skew.interceptor.js.map