import { Settings } from './Settings.js';
import { isChristmas } from './Seasons.js';

/**
 * The Christmas present behind the left tree (ui/TreeSecret.js). Whoever finds it gets the admin console without the password, on
 * this device only and only until Christmas is over on 6 January. It goes by the real date: ?season=christmas puts the trees up on
 * any day, but then the present is empty.
 */
const KEY = 'xmasAdmin';

/** The Christmas a day belongs to: December 2026 and the first days of January 2027 are both 2026. */
const christmasOf = (d) => (d.getMonth() === 0 ? d.getFullYear() - 1 : d.getFullYear());

export const AdminGift = {
  /** Opens the present: true if admin was in it. */
  open(date = new Date()) {
    if (!isChristmas(date)) return false;
    Settings.set(KEY, christmasOf(date));
    return true;
  },
  /** Found this Christmas, and it is still Christmas. */
  active(date = new Date()) { return isChristmas(date) && Settings.get(KEY, null) === christmasOf(date); },
  giveBack() { Settings.set(KEY, null); },
};
