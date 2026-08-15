/**
 * Errors carry a machine-readable code and a bilingual customer-facing
 * message. A customer should never see an English stack-trace fragment on an
 * Arabic page, and support should never have to guess which failure happened
 * from prose alone.
 */

import type { Locale } from "./locale.js";

export type ErrorCode =
  | "VALIDATION_FAILED"
  | "NOT_FOUND"
  | "SLOT_UNAVAILABLE"
  | "SLOT_HOLD_EXPIRED"
  | "PRICE_CHANGED"
  | "ODOO_UNAVAILABLE"
  | "ODOO_REJECTED"
  | "PAYMENT_FAILED"
  | "PAYMENT_DECLINED"
  | "DUPLICATE_REQUEST"
  | "RATE_LIMITED"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "MESSAGING_FAILED"
  | "INTERNAL";

const messages: Record<ErrorCode, { ar: string; en: string }> = {
  VALIDATION_FAILED: {
    ar: "تعذّر إكمال الطلب. تأكد من صحة البيانات المدخلة.",
    en: "We couldn't process that. Please check the details and try again.",
  },
  NOT_FOUND: {
    ar: "لم نعثر على ما تبحث عنه.",
    en: "We couldn't find what you're looking for.",
  },
  SLOT_UNAVAILABLE: {
    ar: "هذا الموعد لم يعد متاحاً. اختر وقتاً آخر ونسعد بخدمتك.",
    en: "That time is no longer available. Please choose another.",
  },
  SLOT_HOLD_EXPIRED: {
    ar: "انتهت مدة حجز الموعد المؤقت. اختر وقتك من جديد.",
    en: "Your temporary hold expired. Please pick your time again.",
  },
  PRICE_CHANGED: {
    ar: "تغيّر سعر الخدمة. راجع التفاصيل قبل إتمام الحجز.",
    en: "The price has changed. Please review before confirming.",
  },
  ODOO_UNAVAILABLE: {
    ar: "نظامنا غير متاح مؤقتاً. حاول بعد قليل أو تواصل معنا.",
    en: "Our system is briefly unavailable. Please try again shortly.",
  },
  ODOO_REJECTED: {
    ar: "تعذّر إتمام العملية. فريقنا سيتواصل معك.",
    en: "We couldn't complete that. Our team will follow up with you.",
  },
  PAYMENT_FAILED: {
    ar: "لم تكتمل عملية الدفع. لم يتم خصم أي مبلغ.",
    en: "The payment didn't complete. You have not been charged.",
  },
  PAYMENT_DECLINED: {
    ar: "رُفضت عملية الدفع من البنك. جرّب وسيلة دفع أخرى.",
    en: "Your bank declined the payment. Please try another method.",
  },
  DUPLICATE_REQUEST: {
    ar: "تم استلام طلبك مسبقاً.",
    en: "We already received this request.",
  },
  RATE_LIMITED: {
    ar: "محاولات كثيرة خلال وقت قصير. انتظر قليلاً ثم أعد المحاولة.",
    en: "Too many attempts. Please wait a moment and try again.",
  },
  UNAUTHORIZED: {
    ar: "يلزم تسجيل الدخول للمتابعة.",
    en: "Please sign in to continue.",
  },
  FORBIDDEN: {
    ar: "لا تملك صلاحية الوصول لهذا المحتوى.",
    en: "You don't have access to this.",
  },
  MESSAGING_FAILED: {
    ar: "تعذّر إرسال الرسالة. سنعيد المحاولة تلقائياً.",
    en: "We couldn't send that message. We'll retry automatically.",
  },
  INTERNAL: {
    ar: "حدث خطأ غير متوقع. فريقنا على علم بالأمر.",
    en: "Something went wrong. Our team has been notified.",
  },
};

const httpStatus: Record<ErrorCode, number> = {
  VALIDATION_FAILED: 400,
  NOT_FOUND: 404,
  SLOT_UNAVAILABLE: 409,
  SLOT_HOLD_EXPIRED: 410,
  PRICE_CHANGED: 409,
  ODOO_UNAVAILABLE: 503,
  ODOO_REJECTED: 502,
  PAYMENT_FAILED: 402,
  PAYMENT_DECLINED: 402,
  DUPLICATE_REQUEST: 409,
  RATE_LIMITED: 429,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  MESSAGING_FAILED: 502,
  INTERNAL: 500,
};

export interface AppErrorOptions {
  /** Internal detail for logs and Sentry. Never shown to a customer. */
  detail?: string;
  cause?: unknown;
  /** Whether a retry of the identical request could succeed. */
  retryable?: boolean;
  context?: Record<string, unknown>;
}

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly retryable: boolean;
  readonly context: Record<string, unknown>;

  constructor(code: ErrorCode, options: AppErrorOptions = {}) {
    super(options.detail ?? messages[code].en, { cause: options.cause });
    this.name = "AppError";
    this.code = code;
    this.status = httpStatus[code];
    this.retryable = options.retryable ?? defaultRetryable(code);
    this.context = options.context ?? {};
  }

  /** The message a customer sees, in their language. */
  customerMessage(locale: Locale): string {
    return messages[this.code][locale];
  }

  toJSON(locale: Locale = "ar") {
    return {
      code: this.code,
      message: this.customerMessage(locale),
      retryable: this.retryable,
    };
  }
}

function defaultRetryable(code: ErrorCode): boolean {
  return code === "ODOO_UNAVAILABLE" || code === "RATE_LIMITED" || code === "MESSAGING_FAILED";
}

export function isAppError(value: unknown): value is AppError {
  return value instanceof AppError;
}

/** Wrap anything thrown into an AppError without losing the original. */
export function toAppError(value: unknown, fallback: ErrorCode = "INTERNAL"): AppError {
  if (isAppError(value)) return value;
  return new AppError(fallback, {
    detail: value instanceof Error ? value.message : String(value),
    cause: value,
  });
}
