export class WikiServiceError extends Error {
    status: number;
    payload?: unknown;

    constructor(message: string, status: number, payload?: unknown) {
        super(message);
        this.name = "WikiServiceError";
        this.status = status;
        this.payload = payload;
    }
}
