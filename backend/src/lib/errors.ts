/** Erreur métier : renvoyée au client sous la forme { error: { code, message } } avec le statut HTTP donné. */
export class AppError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status = 422,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const notFound = (what = 'Ressource') => new AppError('NOT_FOUND', `${what} introuvable`, 404);
export const forbidden = (msg = 'Action non autorisée') => new AppError('FORBIDDEN', msg, 403);
export const conflict = (code: string, msg: string) => new AppError(code, msg, 409);
