/** The one place server pages read the wall clock (keeps render functions free of direct impure calls). */
export const nowMs = (): number => Date.now();
export const nowDate = (): Date => new Date();
