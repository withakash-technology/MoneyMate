// Feature modules plug into the data store here.
//
//   { name: 'wallets', create: (ctx) => ({ api, snapshot, init? }) }
//
// ctx = { db, getUserId, withOwner, nowISO, changed(what), activeProfileId() }.
// `snapshot()` is merged into the store snapshot as snapshot.features[name];
// `api` is exposed as store.features[name] (and via useFeature(name)).
// Each feature lives in its own file - do not edit this registry.
import { walletsFeature } from './wallets';
import { debtsFeature } from './debts';
import { toolsFeature } from './tools';

export const FEATURES = [walletsFeature, debtsFeature, toolsFeature];
