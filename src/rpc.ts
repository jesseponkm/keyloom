import {
  decode, encode, RequestSchema, ResponseSchema,
  type Notification, type Reply, type Request, type Response,
} from "./proto";

const SOF = 0xab;
const ESC = 0xac;
const EOF = 0xad;

export function frame(data: Uint8Array): Uint8Array {
  const out = [SOF];
  for (const b of data) {
    if (b === SOF || b === ESC || b === EOF) out.push(ESC);
    out.push(b);
  }
  out.push(EOF);
  return Uint8Array.from(out);
}

/** Returns a push function that calls onFrame for every complete frame. Noise between frames is skipped. */
export function deframer(onFrame: (data: Uint8Array) => void) {
  let data: number[] | null = null;
  let escaped = false;
  return (chunk: Uint8Array) => {
    for (const b of chunk) {
      if (escaped) {
        data!.push(b);
        escaped = false;
      } else if (b === SOF) data = [];
      else if (!data) continue;
      else if (b === ESC) escaped = true;
      else if (b === EOF) {
        const done = Uint8Array.from(data);
        data = null;
        onFrame(done);
      } else data.push(b);
    }
  };
}

export interface Transport {
  label: string;
  start(onData: (chunk: Uint8Array) => void, onClose: () => void): void | Promise<void>;
  write(data: Uint8Array): Promise<void>;
  close(): Promise<void>;
}

export const UNLOCK_REQUIRED = 1;

export class RpcError extends Error {
  constructor(readonly condition: number) {
    super(condition === UNLOCK_REQUIRED ? "The keyboard is locked." : `The keyboard rejected the request (code ${condition}).`);
  }
}

export class Rpc {
  private nextId = 0;
  private tail: Promise<unknown> = Promise.resolve();
  private waiting: { id: number; resolve: (r: Reply) => void; reject: (e: Error) => void } | null = null;
  private closed = false;

  constructor(
    private transport: Transport,
    private onNotification: (n: Notification) => void,
    private onClose: () => void,
  ) {}

  async start() {
    const push = deframer((data) => {
      let msg: Response;
      try {
        msg = decode<Response>(ResponseSchema, data);
      } catch (e) {
        console.warn("Skipped an unreadable frame", e);
        return;
      }
      if (msg.notification) this.onNotification(msg.notification);
      const reply = msg.requestResponse;
      if (reply && reply.requestId === this.waiting?.id) this.waiting.resolve(reply);
    });
    await this.transport.start(push, () => this.end());
  }

  /** Requests go out one at a time: the firmware's receive buffer is only a few dozen bytes. */
  call(req: Omit<Request, "requestId">, timeout = 10_000): Promise<Reply> {
    const p = this.tail.then(() => this.send(req, timeout));
    this.tail = p.catch(() => {});
    return p;
  }

  private async send(req: Omit<Request, "requestId">, timeout: number): Promise<Reply> {
    if (this.closed) throw new Error("The keyboard is disconnected.");
    const id = this.nextId++;
    let timer: ReturnType<typeof setTimeout>;
    try {
      const reply = await new Promise<Reply>((resolve, reject) => {
        this.waiting = { id, resolve, reject };
        timer = setTimeout(() => reject(new Error("The keyboard didn't answer in time.")), timeout);
        this.transport.write(frame(encode(RequestSchema, { requestId: id, ...req }))).catch(reject);
      });
      if (reply.meta?.simpleError !== undefined) throw new RpcError(reply.meta.simpleError);
      return reply;
    } finally {
      clearTimeout(timer!);
      this.waiting = null;
    }
  }

  private end() {
    if (this.closed) return;
    this.closed = true;
    this.waiting?.reject(new Error("The keyboard is disconnected."));
    this.onClose();
  }

  async close() {
    this.end();
    await this.transport.close();
  }
}
