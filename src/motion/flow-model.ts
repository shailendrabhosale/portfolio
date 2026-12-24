/**
 * Pure model behind the ChatConnect diagram: at-least-once delivery plus a
 * unique client message id gives exactly one stored row. No DOM, unit tested.
 */
export type NodeId = 'client' | 'gateway' | 'chat' | 'chatdb';
export type EdgeId = 'client-gateway' | 'gateway-chat' | 'chat-chatdb';

export type Step =
  | { type: 'move'; edge: EdgeId; back: boolean; lost?: boolean }
  | { type: 'at'; node: NodeId; say: string }
  | { type: 'attempt' }
  | { type: 'stored' };

export interface InsertResult { seq: number; replayed: boolean }

export class MessageStore {
  #rows = new Map<string, number>();
  #next = 1;

  get rows(): number { return this.#rows.size; }

  /** Same id twice returns the original sequence number and stores nothing new. */
  insert(clientMsgId: string): InsertResult {
    const existing = this.#rows.get(clientMsgId);
    if (existing !== undefined) return { seq: existing, replayed: true };
    const seq = this.#next++;
    this.#rows.set(clientMsgId, seq);
    return { seq, replayed: false };
  }
}

function attempt(store: MessageStore, id: string, loseReply: boolean): Step[] {
  const { seq, replayed } = store.insert(id);
  return [
    { type: 'attempt' },
    { type: 'move', edge: 'client-gateway', back: false },
    { type: 'at', node: 'gateway', say: 'gateway: JWT valid, routed to chat-service' },
    { type: 'move', edge: 'gateway-chat', back: false },
    { type: 'at', node: 'chat', say: 'chat-service: token checked again, writing' },
    { type: 'move', edge: 'chat-chatdb', back: false },
    { type: 'stored' },
    {
      type: 'at',
      node: 'chatdb',
      say: replayed ? `chatdb: id already stored, returning seq ${seq}` : `chatdb: stored as seq ${seq}`,
    },
    { type: 'move', edge: 'chat-chatdb', back: true },
    { type: 'move', edge: 'gateway-chat', back: true },
    loseReply
      ? { type: 'move', edge: 'client-gateway', back: true, lost: true }
      : { type: 'move', edge: 'client-gateway', back: true },
    {
      type: 'at',
      node: 'client',
      say: loseReply
        ? 'reply lost: the client retries with the same message id'
        : replayed
          ? `client: got seq ${seq}. Sent twice, stored once.`
          : `client: message ${seq} delivered`,
    },
  ];
}

/** Runs the model up front and returns the steps to animate. */
export function plan(store: MessageStore, clientMsgId: string, loseReply: boolean): Step[] {
  const first = attempt(store, clientMsgId, loseReply);
  return loseReply ? [...first, ...attempt(store, clientMsgId, false)] : first;
}
