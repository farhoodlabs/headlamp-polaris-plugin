const PREFIX = 'polaris.fairwinds.com/';

/** Annotation that exempts a resource from every check. */
export const EXEMPT_ALL = `${PREFIX}exempt`;

export interface Exemption {
  annotation: string;
  /** Exempted check, or null for all checks */
  checkId: string | null;
}

export function getExemptionAnnotation(checkId: string): string {
  return `${PREFIX}${checkId}-exempt`;
}

/** Lists the exemptions set on a resource. Like Polaris, only accepts the value "true". */
export function getExemptions(annotations: Record<string, string> | undefined): Exemption[] {
  return Object.entries(annotations ?? {})
    .filter(
      ([annotation, value]) => annotation.startsWith(PREFIX) && value.toLowerCase() === 'true'
    )
    .flatMap<Exemption>(([annotation]) => {
      if (annotation === EXEMPT_ALL) return [{ annotation, checkId: null }];
      const checkId = annotation.match(/^polaris\.fairwinds\.com\/(.+)-exempt$/)?.[1];
      return checkId ? [{ annotation, checkId }] : [];
    })
    .sort((a, b) => (a.checkId ?? '').localeCompare(b.checkId ?? ''));
}
