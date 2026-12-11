import { Cover, type CoverKind } from './Cover';

/** A photo when there is one, otherwise the illustrated cover: never an empty box. */
export function Media({ src, kind, seed, alt, className, eager }: { src?: string | null; kind: CoverKind; seed: string; alt: string; className?: string; eager?: boolean }) {
  if (src) return <img className={className} src={src} alt={alt} loading={eager ? 'eager' : 'lazy'} />;
  return <Cover className={className} kind={kind} seed={seed} />;
}
