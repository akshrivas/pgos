import { Cover, type CoverKind } from './Cover';

/** Photo gallery; without photos, a set of illustrated covers so the page never shows an empty box. */
export function Gallery({ photos, kind, seed, name, extra }: { photos: string[]; kind: CoverKind; seed: string; name: string; extra?: CoverKind[] }) {
  if (photos.length) {
    return (
      <div className={`gallery${photos.length === 1 ? ' single' : ''}`}>
        <img src={photos[0]} alt={`${name} photo 1`} />
        {photos.length > 1 ? (
          <div className="side">
            {photos.slice(1, 3).map((p, i) => (
              <img key={p} src={p} alt={`${name} photo ${i + 2}`} loading="lazy" />
            ))}
          </div>
        ) : null}
      </div>
    );
  }
  const side = extra ?? [kind, kind];
  return (
    <div className="gallery" aria-hidden>
      <Cover kind={kind} seed={seed} />
      <div className="side">
        <Cover kind={side[0]!} seed={`${seed}-2`} />
        <Cover kind={side[1]!} seed={`${seed}-3`} />
      </div>
    </div>
  );
}
