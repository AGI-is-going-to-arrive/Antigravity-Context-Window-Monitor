/** Shared wire constants and types. This file must stay free of DOM and Node dependencies. */
export const CDP_ACTION_BINDING_NAME = '__acmOverlayActionV1';

export type CdpOverlayBridgeAuth =
    | { authMode: 'inert'; bridgeBinding?: never; bridgeUrl?: never; bridgeToken?: never }
    | ({ authMode: 'bridge'; bridgeToken: string } & (
        | { bridgeUrl: string; bridgeBinding?: typeof CDP_ACTION_BINDING_NAME }
        | { bridgeBinding: typeof CDP_ACTION_BINDING_NAME; bridgeUrl?: never }
    ));

export interface CdpOverlayActionReceipt {
    reqId: string;
    ok: boolean;
    command?: string;
    result?: {
        accepted?: boolean;
        ackFocusRevision?: number;
    };
    statusCode?: number;
    code?: string;
    error?: string;
}
