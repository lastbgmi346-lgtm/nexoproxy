const crypto = require('crypto');

const API_SECRET = process.env.API_SECRET || 'NX_9f4a8c2e7b1d6035a9e4c8f2b7d1063e';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'NEXO@2026';

const SLOT_MAP = {
  GameFacade: 0, gameFacade: 0,
  GameFacade_P2: 1, StaticGame: 1,
  StaticGame_Fallback: 2,
  BaseGame_Match: 3, CurrentMatch: 3,
  Match_PlayerDict: 4, DictionaryEntities: 4,
  Match_LocalPlayer: 5, localPlayer: 5,
  Dict_Hash: 6,
  Dict_Entries: 7,
  Dict_Count: 8,
  Dict_ArrayHeader: 9,
  Dict_EntryStride: 10,
  Dict_EntryValue: 11,
  Player_Rotation: 12, AimRotation: 12,
  Player_AimRotation2: 13, AimRotation_Alt: 13,
  Player_HeadTF: 14, Bones_Head: 14,
  Player_RootTF: 15, Bones_Root: 15, Bones_Hip: 15,
  Player_Camera: 16, FollowCamera: 16,
  Player_Avatar: 17, AvatarManager: 17,
  Player_IsFiring: 18, IsFiring: 18,
  Player_HP: 19, Player_Data: 19,
  Player_IsDead: 20,
  Player_IsKnocked: 21,
  Player_Name: 22,
  Player_BulletInfo: 23,
  Player_DeathInfo: 24, Player_ShadowBase: 24,
  Player_MainCamera: 25,
  Transform_Object: 26,
  Transform_Hierarchy: 27,
  Transform_Matrix: 28,
  Transform_MatrixList: 29,
  String_Length: 30,
  String_Chars: 31,
  Avatar_Uma: 32, AvatarObj: 32,
  Uma_Visible: 33, Avatar_IsVisible: 33,
  Uma_Data: 34, Avatar_Data: 34,
  UmaData_Skip: 35, Avatar_IsTeam: 35,
  Camera_Follow: 36,
  Camera_IntPtr: 37,
  Camera_Matrix: 38,
  HP_Value: 39,
  Bullet_SpawnPos: 40,
  Bullet_DirWrite: 41,
  sAim_Base: 42,
  sAim_Ptr1: 43,
  sAim_Ptr2: 44,
  sAim_SpawnPos: 45,
  sAim_DirWrite: 46
};

function encryptResponse(plaintext, secret, nonce) {
  const buf = Buffer.from(plaintext, 'utf8');
  const out = Buffer.alloc(buf.length);
  let blockIdx = 0;
  for (let i = 0; i < buf.length; i += 32) {
    const ks = crypto.createHash('sha256').update(`${secret}|${nonce}|${blockIdx}`).digest();
    const chunkLen = Math.min(32, buf.length - i);
    for (let j = 0; j < chunkLen; j++) {
      out[i + j] = buf[i + j] ^ ks[j];
    }
    blockIdx++;
  }
  return out.toString('base64');
}

function hmacHex(msg, secret) {
  return crypto.createHmac('sha256', secret).update(msg).digest('hex');
}

function safeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

module.exports = { API_SECRET, ADMIN_PASSWORD, SLOT_MAP, encryptResponse, hmacHex, safeEqualHex };

