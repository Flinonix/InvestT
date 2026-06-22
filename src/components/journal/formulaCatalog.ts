/** Элемент списка «Формулы»: что вставить и нужен ли выбор диапазона. */
export type FormulaCatalogEntry =
  | {
      id: string;
      kind: 'range';
      /** Имя функции в формуле, напр. SUM → =SUM(диапазон) */
      fn: string;
      label: string;
      description: string;
    }
  | {
      id: string;
      kind: 'template';
      label: string;
      description: string;
      /** Готовая формула (с =), подставляется в активную ячейку */
      template: string;
    };

export const FORMULA_CATALOG: FormulaCatalogEntry[] = [
  { id: 'sum', kind: 'range', fn: 'SUM', label: 'SUM', description: 'Сумма диапазона' },
  { id: 'avg', kind: 'range', fn: 'AVERAGE', label: 'AVERAGE', description: 'Среднее арифметическое' },
  { id: 'min', kind: 'range', fn: 'MIN', label: 'MIN', description: 'Минимум' },
  { id: 'max', kind: 'range', fn: 'MAX', label: 'MAX', description: 'Максимум' },
  { id: 'count', kind: 'range', fn: 'COUNT', label: 'COUNT', description: 'Число числовых ячеек' },
  { id: 'counta', kind: 'range', fn: 'COUNTA', label: 'COUNTA', description: 'Число непустых ячеек' },
  { id: 'product', kind: 'range', fn: 'PRODUCT', label: 'PRODUCT', description: 'Произведение' },
  { id: 'median', kind: 'range', fn: 'MEDIAN', label: 'MEDIAN', description: 'Медиана' },
  { id: 'stdev', kind: 'range', fn: 'STDEV', label: 'STDEV', description: 'Стандартное отклонение (выборка)' },
  { id: 'var', kind: 'range', fn: 'VAR', label: 'VAR', description: 'Дисперсия (выборка)' },
  {
    id: 'if',
    kind: 'template',
    label: 'IF',
    description: 'Условие (подставьте свои ссылки)',
    template: '=IF(A2>0,1,0)',
  },
  {
    id: 'vlookup',
    kind: 'template',
    label: 'VLOOKUP',
    description: 'Поиск в таблице (отредактируйте ссылки)',
    template: '=VLOOKUP(A2,A2:B10,2,FALSE)',
  },
  {
    id: 'concat',
    kind: 'template',
    label: 'CONCAT',
    description: 'Склеить текст из ячеек',
    template: '=CONCAT(A2,B2)',
  },
];
