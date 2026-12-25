import { MobileCleaningOpenQueryDto, MobileCleaningSaveDto } from './dto/mobile-cleaning.dto';
import { MobileCleaningService, type MobileCleaningOpen, type MobileCleaningPickBranch, type MobileCleaningSaved } from './mobile-cleaning.service';
type MobileSuccess<T> = {
    success: true;
    message: string;
    data: T;
};
export declare class MobileCleaningController {
    private readonly service;
    constructor(service: MobileCleaningService);
    open(q: MobileCleaningOpenQueryDto): Promise<MobileSuccess<MobileCleaningOpen | MobileCleaningPickBranch>>;
    save(dto: MobileCleaningSaveDto): Promise<MobileSuccess<MobileCleaningSaved>>;
}
export {};
