import 'react-native-get-random-values';
import { v4 as uuidv4, v5 as uuidv5 } from 'uuid';

export const uuid = () => uuidv4();

// Fixed namespace for ids that must be reproducible (see uuidFrom).
const NAMESPACE = '6f1c3b0e-8d57-4c6a-9a39-2b1d5e7f4a10';

// Same input -> same id, on every device. Used where two devices may create
// "the same" row independently (a recurring entry coming due) so the copies
// collapse into one instead of duplicating.
export const uuidFrom = (name) => uuidv5(String(name), NAMESPACE);
