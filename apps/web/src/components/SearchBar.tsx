import { SortSelect } from './SortSelect';

export type SP = Record<string, string | string[] | undefined>;

/** All values of a query key (repeated keys come as arrays). */
export const all = (sp: SP, k: string): string[] => {
  const v = sp[k];
  return v === undefined ? [] : Array.isArray(v) ? v : [v];
};
export const one = (sp: SP, k: string): string | undefined => all(sp, k)[0];

/** Hidden copies of the current query, so one form does not wipe what another set. */
export function Keep({ sp, except }: { sp: SP; except: string[] }) {
  return (
    <>
      {Object.keys(sp)
        .filter((k) => !except.includes(k))
        .flatMap((k) => all(sp, k).filter((v) => v !== '').map((v, i) => <input key={`${k}-${i}`} type="hidden" name={k} value={v} />))}
    </>
  );
}

/**
 * Always-visible search and sort row above results. Changing the sort submits at once;
 * the search keeps every filter that is on.
 */
export function SearchBar({
  sp,
  placeholder,
  label,
  sorts,
}: {
  sp: SP;
  placeholder: string;
  label: string;
  sorts: { value: string; label: string }[];
}) {
  return (
    <form className="searchbar" method="get" role="search">
      <Keep sp={sp} except={['q', 'sort']} />
      <div className="searchbar-q">
        <input type="search" name="q" defaultValue={one(sp, 'q') ?? ''} placeholder={placeholder} aria-label={label} enterKeyHint="search" />
        <button className="btn btn-ink" type="submit">
          Search
        </button>
      </div>
      <label className="searchbar-sort">
        <span>Sort</span>
        <SortSelect name="sort" defaultValue={one(sp, 'sort') ?? 'RECOMMENDED'} options={sorts} />
      </label>
    </form>
  );
}
