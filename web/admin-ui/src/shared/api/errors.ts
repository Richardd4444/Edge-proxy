// Errores de API normalizados. Nunca se muestran al usuario mensajes técnicos crudos.

export interface ApiFieldError {
  path: string;
  message: string;
}

export class ApiError extends Error {
  readonly status: number;
  readonly fieldErrors: ApiFieldError[];
  readonly requestId: string | null;
  readonly retryAfterSeconds: number | null;

  constructor(
    status: number,
    message: string,
    options: { fieldErrors?: ApiFieldError[]; requestId?: string | null; retryAfterSeconds?: number | null } = {},
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.fieldErrors = options.fieldErrors ?? [];
    this.requestId = options.requestId ?? null;
    this.retryAfterSeconds = options.retryAfterSeconds ?? null;
  }
}

/** status 0 = red/timeout; status -1 = respuesta con formato inesperado. */
export function toUserMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return 'Ocurrió un error inesperado. Intenta de nuevo.';
  const ref = error.requestId ? ` (referencia: ${error.requestId})` : '';
  switch (error.status) {
    case 0:
      return 'No fue posible contactar el Admin API. Revisa tu conexión e intenta de nuevo.';
    case -1:
      return `El Admin API respondió con un formato inesperado${ref}.`;
    case 401:
      return 'Tu sesión expiró. Inicia sesión de nuevo.';
    case 403:
      return 'No tienes permisos para realizar esta acción.';
    case 404:
      return 'El recurso solicitado no existe o fue eliminado.';
    case 409:
      return 'Otra persona modificó la configuración mientras editabas. Recarga para ver los cambios y vuelve a aplicar los tuyos.';
    case 422:
      return error.fieldErrors.length > 0
        ? `La configuración no es válida: ${error.fieldErrors.map((e) => `${e.path}: ${e.message}`).join('; ')}`
        : `La configuración no es válida: ${error.message}`;
    case 429: {
      const wait = error.retryAfterSeconds ? ` en ${error.retryAfterSeconds} s` : ' en unos segundos';
      return `Demasiadas solicitudes. Intenta de nuevo${wait}.`;
    }
    default:
      return error.status >= 500
        ? `El Admin API no está disponible en este momento${ref}. Intenta de nuevo en unos minutos.`
        : `No se pudo completar la operación${ref}.`;
  }
}
