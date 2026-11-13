import { RoomClient } from './room-client';
import { PeerRoomTransport } from '../online/peer-room-transport.mjs';
import engineSource from '../online/room-engine.cjs?raw';
import gameSource from '../miniprogram/utils/game-engine.js?raw';
import promptSource from '../miniprogram/utils/wheel-prompts.js?raw';
import wordsSource from '../miniprogram/utils/drawing-words.js?raw';
import { loadModule } from './wxml-adapter';

const games = loadModule(gameSource, { './wheel-prompts': loadModule(promptSource) });
const engine = loadModule(engineSource, { '../miniprogram/utils/game-engine': games, '../miniprogram/utils/drawing-words': loadModule(wordsSource) });

export class PeerRoomClient extends RoomClient {
  constructor(onRoom, onConnection) {
    super(onRoom, onConnection);
    this.transport = new PeerRoomTransport({ engine, onEnded: error => { this.stop(); this.onConnection('expired', error); } });
  }
  request(path, options = {}) { return this.transport.request(path, { ...options, session: options.session === undefined ? this.session : options.session }); }
  async enter(kind, name, code) { this.stop(); this.transport.close(); return super.enter(kind, name, code); }
  async resume(session) {
    if (session.transport !== 'peer') throw Object.assign(new Error('已升级为手机直连，请重新创建或加入房间'), { status: 401 });
    return super.resume(session);
  }
  forget() { super.forget(); this.transport.close(); }
  dispose() { this.stop(); this.transport.close(); }
}
