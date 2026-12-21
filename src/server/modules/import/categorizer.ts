/*
 * Патерн «Ланцюжок обов'язків» (Chain of Responsibility) — автокатегоризація операцій.
 *
 * Кожна ланка пробує визначити категорію і, якщо не може, передає запит далі:
 *   правила користувача → MCC-код (Monobank) → категорія банку (Приват24) → відомі назви магазинів.
 * Порядок ланок задає пріоритет: власні правила завжди важливіші за вбудовані.
 */

export type CategorizeInput = {
  description: string;
  type: 'income' | 'expense';
  mcc?: number;
  bankCategory?: string;
};

export type CategoryRef = { id: number; name: string; type: 'income' | 'expense' };
export type UserRule = { pattern: string; categoryId: number };
export type CategorizeContext = { categories: CategoryRef[]; rules: UserRule[] };
export type CategorizeResult = { categoryId: number; reason: string } | null;

export abstract class CategorizationHandler {
  private next: CategorizationHandler | null = null;

  setNext(handler: CategorizationHandler): CategorizationHandler {
    this.next = handler;
    return handler;
  }

  handle(input: CategorizeInput, ctx: CategorizeContext): CategorizeResult {
    return this.tryMatch(input, ctx) ?? this.next?.handle(input, ctx) ?? null;
  }

  protected abstract tryMatch(input: CategorizeInput, ctx: CategorizeContext): CategorizeResult;

  /** Шукає категорію користувача потрібного типу за однією з назв. */
  protected byName(ctx: CategorizeContext, type: CategorizeInput['type'], names: string[]): CategoryRef | undefined {
    const wanted = names.map((n) => n.toLowerCase());
    return ctx.categories.find((c) => c.type === type && wanted.includes(c.name.toLowerCase()));
  }
}

export class UserRulesHandler extends CategorizationHandler {
  protected tryMatch(input: CategorizeInput, ctx: CategorizeContext): CategorizeResult {
    const text = input.description.toLowerCase();
    // довший шаблон точніший: «сільпо доставка» важливіший за «сільпо»
    const rule = [...ctx.rules].sort((a, b) => b.pattern.length - a.pattern.length)
      .find((r) => text.includes(r.pattern.toLowerCase()));
    const category = rule && ctx.categories.find((c) => c.id === rule.categoryId && c.type === input.type);
    return category ? { categoryId: category.id, reason: `Правило «${rule.pattern}»` } : null;
  }
}

const MCC_GROUPS: { codes: number[]; names: string[] }[] = [
  { codes: [5411, 5412, 5422, 5441, 5451, 5462, 5499, 5311, 5331], names: ['Продукти'] },
  { codes: [5812, 5813, 5814], names: ['Кафе і ресторани'] },
  { codes: [4111, 4121, 4131, 4789, 5541, 5542, 7523, 4112], names: ['Транспорт'] },
  { codes: [5912, 8011, 8021, 8062, 8071, 8099, 8043], names: ['Здоров\'я'] },
  { codes: [7832, 7841, 7922, 7991, 7996, 7999, 5815, 5816, 5817, 5818, 5735], names: ['Розваги'] },
  { codes: [4900, 4814, 4816, 4899, 6513], names: ['Житло і комуналка'] },
];

export class MccHandler extends CategorizationHandler {
  protected tryMatch(input: CategorizeInput, ctx: CategorizeContext): CategorizeResult {
    if (!input.mcc) return null;
    const group = MCC_GROUPS.find((g) => g.codes.includes(input.mcc!));
    const category = group && this.byName(ctx, input.type, group.names);
    return category ? { categoryId: category.id, reason: `MCC ${input.mcc}` } : null;
  }
}

const KEYWORDS: { words: string[]; names: string[]; type?: 'income' | 'expense' }[] = [
  { words: ['продукт', 'супермаркет', 'сільпо', 'атб', 'novus', 'фора', 'варус', 'metro', 'ашан', 'auchan', 'silpo'], names: ['Продукти'] },
  { words: ['кафе', 'ресторан', 'бар', 'кав', 'coffee', 'mcdonald', 'kfc', 'пузата', 'glovo'], names: ['Кафе і ресторани'] },
  { words: ['транспорт', 'таксі', 'uklon', 'bolt', 'uber', 'паливо', 'азс', 'wog', 'okko', 'метро', 'проїзд'], names: ['Транспорт'] },
  { words: ['комунал', 'мобільн', 'інтернет', 'київстар', 'vodafone', 'lifecell', 'оренда', 'газ', 'світло'], names: ['Житло і комуналка'] },
  { words: ['лік', 'аптек', 'медиц', 'клінік', 'стомат'], names: ['Здоров\'я'] },
  { words: ['розваг', 'кіно', 'netflix', 'spotify', 'megogo', 'youtube', 'steam', 'playstation', 'концерт'], names: ['Розваги'] },
  { words: ['зарплат', 'заробітн', 'salary', 'аванс'], names: ['Зарплата'], type: 'income' },
];

/** Категорія з банківської виписки (Приват24) або назва магазину в описі. */
export class KeywordHandler extends CategorizationHandler {
  constructor(private readonly field: 'bankCategory' | 'description') {
    super();
  }

  protected tryMatch(input: CategorizeInput, ctx: CategorizeContext): CategorizeResult {
    const text = (input[this.field] ?? '').toLowerCase();
    if (!text) return null;
    for (const group of KEYWORDS) {
      // eslint-disable-next-line no-continue
      if (group.type && group.type !== input.type) continue;
      const word = group.words.find((w) => text.includes(w));
      const category = word && this.byName(ctx, input.type, group.names);
      if (category) {
        return {
          categoryId: category.id,
          reason: this.field === 'bankCategory' ? `Категорія банку «${input.bankCategory}»` : `Ключове слово «${word}»`,
        };
      }
    }
    return null;
  }
}

export function buildCategorizer(): CategorizationHandler {
  const head = new UserRulesHandler();
  head.setNext(new MccHandler())
    .setNext(new KeywordHandler('bankCategory'))
    .setNext(new KeywordHandler('description'));
  return head;
}
