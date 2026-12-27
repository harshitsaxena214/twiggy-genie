export class AppError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly nextStep: string,
    readonly status = 400,
  ) {
    super(message);
    this.name = "AppError";
  }

  toJSON() {
    return { code: this.code, message: this.message, next_step: this.nextStep };
  }
}
