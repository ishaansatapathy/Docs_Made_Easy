/** Speaks the lessons of a site until signal ends it. every: so often it says that it is still speaking, in milliseconds. */
export function studio(o: { site: string; key: string; signal?: AbortSignal; say?: (text: string) => void; every?: number }): Promise<void>;
