/** Speaks the lessons of a site until signal ends it. every: so often it says that it is still speaking. idle: after so long without work it ends by itself. All in milliseconds. */
export function studio(o: { site: string; key: string; signal?: AbortSignal; say?: (text: string) => void; every?: number; idle?: number }): Promise<void>;
