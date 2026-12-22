import { type SqlScope } from '../../reports/party-outstanding/party-outstanding.sql';
import type { OutstandingSide } from '../../reports/party-outstanding/types/party-outstanding.types';
import type { AiView } from './catalogue.types';
export declare function pendingBillScope(side: OutstandingSide): SqlScope;
export declare const PENDING_BILL_VIEW: AiView;
