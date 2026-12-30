import { Rocoins } from './Rocoins.js';
import { Settings } from './Settings.js';
import { hashPassword } from './Account.js';
import { AdminGift } from './AdminGift.js';

/**
 * The password-protected Rocoin tools in the account window: give yourself
 * coins, or switch on infinite Rocoins. Only a salted hash of the password is
 * kept here, so the password itself is not sitting in the source. (It is still
 * a client-side gate: it keeps casual clicking out, it is not real security.)
 *
 * At Christmas there is another way in: the present behind the left tree (AdminGift.js). That lasts until 6 January.
 */
const HASH = 'd56b1ef6728735e0aebe9d831cbc1ce7db695b4844c58e4078c0883104d7684e';
const UNLOCKED = 'rocoinToolsUnlocked';
const BORROWED = 'xmasInfinite';   // infinite Rocoins that were switched on with the Christmas present, not the password

export const RocoinTools = {
  onLock: null,   // the menu hangs on here: the Admin button goes back to its place and the Christmas present is full again
  isUnlocked() { return this.knowsPassword() || AdminGift.active(); },
  knowsPassword() { return Settings.get(UNLOCKED, false) === true; },

  /** Checks the password; unlocks the tools on a match. */
  async unlock(password) {
    const ok = (await hashPassword('rocoin-tools', String(password ?? ''))) === HASH;
    if (ok) Settings.set(UNLOCKED, true);
    return ok;
  },

  lock() { Settings.set(UNLOCKED, false); AdminGift.giveBack(); this.onLock?.(); },

  /** Gives coins. Returns the new balance, or null if the tools are locked / the amount is no good. */
  give(amount) {
    const n = Math.floor(Number(amount));
    if (!this.isUnlocked() || !(n > 0)) return null;
    return Rocoins.add(Math.min(n, 1e7));
  },

  setInfinite(on) {
    if (!this.isUnlocked()) return false;
    Rocoins.setInfinite(on);
    Settings.set(BORROWED, !!on && !this.knowsPassword());
    return true;
  },

  /** Christmas is over: infinite Rocoins that came with the present stop (coins you were given are yours). Asked when the menu opens. */
  endOfChristmas() {
    if (!Settings.get(BORROWED, false) || this.isUnlocked()) return false;
    Rocoins.setInfinite(false);
    Settings.set(BORROWED, false);
    return true;
  },
};
