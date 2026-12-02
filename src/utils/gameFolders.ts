/**
 * Game folder tokens used by folder_list / path_list options (e.g. Filter Duplicate Contents).
 *
 * A row holding "$game:charaFemale" instead of a real path is resolved by the CLI against
 * the game path at run time, so the saved setting survives a change of game path.
 * The token names are the CLI's game-path keys (see kkafio/core/game_dirs.py).
 */

export const GAME_FOLDER_PREFIX = '$game:';

/** Where each game folder lives under the game installation (for "Show in Explorer"). */
const GAME_FOLDER_SUBPATHS: Record<string, string> = {
  charaFemale: 'UserData/chara/female',
  charaMale: 'UserData/chara/male',
  coordinate: 'UserData/coordinate',
  scene: 'UserData/Studio/scene',
  mods: 'mods',
  Overlays: 'UserData/Overlays',
};

export function isGameFolderToken(entry: string): boolean {
  return entry.startsWith(GAME_FOLDER_PREFIX);
}

/** The real folder a token points to under `gamePath`, or '' if unknown / no game path. */
export function resolveGameFolderToken(entry: string, gamePath: string): string {
  if (!isGameFolderToken(entry) || !gamePath) return '';
  const sub = GAME_FOLDER_SUBPATHS[entry.slice(GAME_FOLDER_PREFIX.length)];
  if (!sub) return '';
  const base = gamePath.replace(/[\\/]+$/, '');
  const sep = base.includes('\\') ? '\\' : '/';
  return `${base}${sep}${sub.split('/').join(sep)}`;
}
