/**
 * @fileoverview Constant groups of the script API: `shape.*`, `location.*`, `size.*`, `xloc.*`, `yloc.*`, `extend.*`,
 * `display.*`, `format.*`, `font.*`, `scale.*`, `order.*`, `currency.*`, `adjustment.*`, and the `label.style_*`,
 * `line.style_*`, `dayofweek.*` members. Each constant is the string (or number) the functions take, so
 * `plotshape(cond, "Buy", { style: shape.triangleup })` and `{ style: "triangleup" }` are the same.
 *
 * @module script/constants
 */

/** Shapes of `plotshape()` (`style` option): `plotshape(cond, "Buy", { style: shape.triangleup })`. */
export const shape = {
  /** A diagonal cross (x). */
  xcross: 'xcross',
  /** An upright cross (+). */
  cross: 'cross',
  /** A triangle pointing up. */
  triangleup: 'triangleup',
  /** A triangle pointing down. */
  triangledown: 'triangledown',
  /** A small flag. */
  flag: 'flag',
  /** A filled circle. */
  circle: 'circle',
  /** An arrow pointing up. */
  arrowup: 'arrowup',
  /** An arrow pointing down. */
  arrowdown: 'arrowdown',
  /** A label box pointing up (its tip at the value): put it below the bar. */
  labelup: 'labelup',
  /** A label box pointing down (its tip at the value): put it above the bar. */
  labeldown: 'labeldown',
  /** A filled square. */
  square: 'square',
  /** A filled diamond. */
  diamond: 'diamond',
} as const;

/** Where `plotshape()` and `plotchar()` draw their marker (`location` option). */
export const location = {
  /** Above the high of the bar (the default of `plotshape()` and `plotchar()`). */
  abovebar: 'abovebar',
  /** Below the low of the bar. */
  belowbar: 'belowbar',
  /** At the top edge of the pane. */
  top: 'top',
  /** At the bottom edge of the pane. */
  bottom: 'bottom',
  /** At the value of the series itself, read as a price (bars where it is na or 0 get no marker). */
  absolute: 'absolute',
} as const;

/** Sizes of shapes, characters, labels and table texts (`size` / `text_size` options). */
export const size = {
  /** Size chosen by the chart to fit the space. */
  auto: 'auto',
  /** The smallest size. */
  tiny: 'tiny',
  /** Small size. */
  small: 'small',
  /** Normal size. */
  normal: 'normal',
  /** Large size. */
  large: 'large',
  /** The largest size. */
  huge: 'huge',
} as const;

/** What the x coordinates of a drawing (label, line, box, polyline) are (`xloc` option). */
export const xloc = {
  /** Bar indexes: 0 is the first bar, `bar_index` the current one (the default). */
  bar_index: 'bar_index',
  /** UNIX times in milliseconds, such as `time` or `time_close`. */
  bar_time: 'bar_time',
  /** Percents of the pane's width (0 left edge, 100 right edge): the drawing stays in place while the user scrolls and zooms. */
  pane: 'pane',
} as const;

/**
 * Vertical placement of a drawing (`label.new(..., { yloc })`; `line.new`, `box.new` and `polyline.new` take
 * `yloc.price` or `yloc.pane`).
 */
export const yloc = {
  /** At the y value given to the drawing, a price (the default). */
  price: 'price',
  /** Above the high of the bar at the label's x; the y value is not used (labels only). */
  abovebar: 'abovebar',
  /** Below the low of the bar at the label's x; the y value is not used (labels only). */
  belowbar: 'belowbar',
  /** Percents of the pane's height (0 bottom edge, 100 top edge), not prices: the drawing stays at that height while
   *  the user scrolls and zooms the price scale. Not a PineScript value. */
  pane: 'pane',
} as const;

/** How far a line (or a box's top and bottom) is drawn past its two points (`extend` option). */
export const extend = {
  /** Not extended: drawn between its two points only (the default). */
  none: 'none',
  /** Extended to the left edge of the chart, past the first point. */
  left: 'left',
  /** Extended to the right edge of the chart, past the second point. */
  right: 'right',
  /** Extended in both directions. */
  both: 'both',
} as const;

/** Where a plot or an input value is shown (`display` option). */
export const display = {
  /** Not shown anywhere; the values still exist for alerts and other scripts. */
  none: 'none',
  /** Shown everywhere: on the pane, in the status line and in the data window. */
  all: 'all',
  /** Shown only in the data window. */
  data_window: 'data_window',
  /** Shown only in the status line of the script. */
  status_line: 'status_line',
  /** Drawn only on the pane, not in the status line or the data window. */
  pane: 'pane',
} as const;

/** Number formats: the `format` option of `indicator()` and the format of `str.tostring()`. */
export const format = {
  /** The same format as the chart symbol. */
  inherit: 'inherit',
  /** A price, with the precision of the script or of the symbol. */
  price: 'price',
  /** A volume, shortened with K, M, B, T (12345 shows as "12.345K"). */
  volume: 'volume',
  /** A percentage: two decimals and a "%" sign; the value is not multiplied by 100. */
  percent: 'percent',
  /** Rounded to the tick size of the symbol (`syminfo.mintick`). */
  mintick: 'mintick',
} as const;

/** Font families of labels, boxes and table cells (`text_font_family` option). */
export const font = {
  /** The default font of the chart. */
  family_default: 'default',
  /** A monospace font: every character has the same width. */
  family_monospace: 'monospace',
} as const;

/** Price scale a script is attached to (`indicator(..., { scale })`). */
export const scale = {
  /** The right price scale. */
  right: 'right',
  /** The left price scale. */
  left: 'left',
  /** No price scale of its own (for overlay scripts). */
  none: 'none',
} as const;

/** Sort order of `array.sort()`, `array.sort_indices()` and `matrix.sort()`. */
export const order = {
  /** Smallest value first (the default). */
  ascending: 'ascending',
  /** Largest value first. */
  descending: 'descending',
} as const;

/** Price adjustment of a ticker. Kept for compatibility: no function of the library reads it yet. */
export const adjustment = {
  /** Prices not adjusted. */
  none: 'none',
  /** Prices adjusted for splits. */
  splits: 'splits',
  /** Prices adjusted for dividends. */
  dividends: 'dividends',
} as const;

const CURRENCIES = [
  'AED', 'ARS', 'AUD', 'BDT', 'BHD', 'BRL', 'BTC', 'CAD', 'CHF', 'CLP', 'CNY', 'COP', 'CZK', 'DKK', 'EGP', 'ETH',
  'EUR', 'GBP', 'GEL', 'HKD', 'HUF', 'IDR', 'ILS', 'INR', 'ISK', 'JPY', 'KES', 'KRW', 'KWD', 'LKR', 'MAD', 'MXN',
  'MYR', 'NGN', 'NOK', 'NZD', 'PEN', 'PHP', 'PKR', 'PLN', 'QAR', 'RON', 'RSD', 'RUB', 'SAR', 'SEK', 'SGD', 'THB',
  'TND', 'TRY', 'TWD', 'USD', 'USDT', 'VES', 'VND', 'ZAR',
] as const;

type CurrencyCode = (typeof CURRENCIES)[number];

/** The members of `currency`: one constant per currency code, its value the code itself. */
export interface CurrencyConstants {
  /** United Arab Emirates dirham. */
  readonly AED: 'AED';
  /** Argentine peso. */
  readonly ARS: 'ARS';
  /** Australian dollar. */
  readonly AUD: 'AUD';
  /** Bangladeshi taka. */
  readonly BDT: 'BDT';
  /** Bahraini dinar. */
  readonly BHD: 'BHD';
  /** Brazilian real. */
  readonly BRL: 'BRL';
  /** Bitcoin. */
  readonly BTC: 'BTC';
  /** Canadian dollar. */
  readonly CAD: 'CAD';
  /** Swiss franc. */
  readonly CHF: 'CHF';
  /** Chilean peso. */
  readonly CLP: 'CLP';
  /** Chinese yuan. */
  readonly CNY: 'CNY';
  /** Colombian peso. */
  readonly COP: 'COP';
  /** Czech koruna. */
  readonly CZK: 'CZK';
  /** Danish krone. */
  readonly DKK: 'DKK';
  /** Egyptian pound. */
  readonly EGP: 'EGP';
  /** Ether. */
  readonly ETH: 'ETH';
  /** Euro. */
  readonly EUR: 'EUR';
  /** Pound sterling. */
  readonly GBP: 'GBP';
  /** Georgian lari. */
  readonly GEL: 'GEL';
  /** Hong Kong dollar. */
  readonly HKD: 'HKD';
  /** Hungarian forint. */
  readonly HUF: 'HUF';
  /** Indonesian rupiah. */
  readonly IDR: 'IDR';
  /** Israeli new shekel. */
  readonly ILS: 'ILS';
  /** Indian rupee. */
  readonly INR: 'INR';
  /** Icelandic krona. */
  readonly ISK: 'ISK';
  /** Japanese yen. */
  readonly JPY: 'JPY';
  /** Kenyan shilling. */
  readonly KES: 'KES';
  /** South Korean won. */
  readonly KRW: 'KRW';
  /** Kuwaiti dinar. */
  readonly KWD: 'KWD';
  /** Sri Lankan rupee. */
  readonly LKR: 'LKR';
  /** Moroccan dirham. */
  readonly MAD: 'MAD';
  /** Mexican peso. */
  readonly MXN: 'MXN';
  /** Malaysian ringgit. */
  readonly MYR: 'MYR';
  /** Nigerian naira. */
  readonly NGN: 'NGN';
  /** Norwegian krone. */
  readonly NOK: 'NOK';
  /** New Zealand dollar. */
  readonly NZD: 'NZD';
  /** Peruvian sol. */
  readonly PEN: 'PEN';
  /** Philippine peso. */
  readonly PHP: 'PHP';
  /** Pakistani rupee. */
  readonly PKR: 'PKR';
  /** Polish zloty. */
  readonly PLN: 'PLN';
  /** Qatari riyal. */
  readonly QAR: 'QAR';
  /** Romanian leu. */
  readonly RON: 'RON';
  /** Serbian dinar. */
  readonly RSD: 'RSD';
  /** Russian ruble. */
  readonly RUB: 'RUB';
  /** Saudi riyal. */
  readonly SAR: 'SAR';
  /** Swedish krona. */
  readonly SEK: 'SEK';
  /** Singapore dollar. */
  readonly SGD: 'SGD';
  /** Thai baht. */
  readonly THB: 'THB';
  /** Tunisian dinar. */
  readonly TND: 'TND';
  /** Turkish lira. */
  readonly TRY: 'TRY';
  /** New Taiwan dollar. */
  readonly TWD: 'TWD';
  /** United States dollar. */
  readonly USD: 'USD';
  /** Tether (USDT). */
  readonly USDT: 'USDT';
  /** Venezuelan bolivar. */
  readonly VES: 'VES';
  /** Vietnamese dong. */
  readonly VND: 'VND';
  /** South African rand. */
  readonly ZAR: 'ZAR';
  /** No currency (na). */
  readonly NONE: 'NONE';
}

/**
 * Currency codes, such as the `currency` option of `strategy()` or the value of `syminfo.currency`
 * (`currency.USD` is "USD"). `currency.NONE` means no currency (na).
 */
export const currency: CurrencyConstants = {
  ...(Object.fromEntries(CURRENCIES.map((c) => [c, c])) as { readonly [K in CurrencyCode]: K }),
  NONE: 'NONE',
} as const;

/** Label styles, available as `label.style_*` (`label.new(..., { style })`). */
export const labelStyles = {
  /** No shape: the text only. */
  style_none: 'none',
  /** A diagonal cross (x) on the point. */
  style_xcross: 'xcross',
  /** An upright cross (+) on the point. */
  style_cross: 'cross',
  /** A triangle pointing up. */
  style_triangleup: 'triangleup',
  /** A triangle pointing down. */
  style_triangledown: 'triangledown',
  /** A small flag. */
  style_flag: 'flag',
  /** A filled circle. */
  style_circle: 'circle',
  /** An arrow pointing up. */
  style_arrowup: 'arrowup',
  /** An arrow pointing down. */
  style_arrowdown: 'arrowdown',
  /** A text box pointing up: its tip on the point, the box below it. */
  style_label_up: 'label_up',
  /** A text box pointing down: its tip on the point, the box above it. */
  style_label_down: 'label_down',
  /** A text box pointing left: its tip on the point, the box to the right. */
  style_label_left: 'label_left',
  /** A text box pointing right: its tip on the point, the box to the left. */
  style_label_right: 'label_right',
  /** A text box whose lower-left corner is on the point (the box above and to the right). */
  style_label_lower_left: 'label_lower_left',
  /** A text box whose lower-right corner is on the point (the box above and to the left). */
  style_label_lower_right: 'label_lower_right',
  /** A text box whose upper-left corner is on the point (the box below and to the right). */
  style_label_upper_left: 'label_upper_left',
  /** A text box whose upper-right corner is on the point (the box below and to the left). */
  style_label_upper_right: 'label_upper_right',
  /** A text box centred on the point, without a tip. */
  style_label_center: 'label_center',
  /** A filled square. */
  style_square: 'square',
  /** A filled diamond. */
  style_diamond: 'diamond',
  /** The text only, with an outline in the label colour. */
  style_text_outline: 'text_outline',
} as const;

/** Line styles, available as `line.style_*` (lines, boxes and polylines). */
export const lineStyles = {
  /** A solid line (the default). */
  style_solid: 'solid',
  /** A dotted line. */
  style_dotted: 'dotted',
  /** A dashed line. */
  style_dashed: 'dashed',
  /** A solid line with an arrowhead at its first point. */
  style_arrow_left: 'arrow_left',
  /** A solid line with an arrowhead at its second point. */
  style_arrow_right: 'arrow_right',
  /** A solid line with an arrowhead at both ends. */
  style_arrow_both: 'arrow_both',
} as const;

/** Days of the week as `dayofweek()` gives them, available as `dayofweek.*` (1 = Sunday ... 7 = Saturday). */
export const daysOfWeek = {
  /** Sunday (1). */
  sunday: 1,
  /** Monday (2). */
  monday: 2,
  /** Tuesday (3). */
  tuesday: 3,
  /** Wednesday (4). */
  wednesday: 4,
  /** Thursday (5). */
  thursday: 5,
  /** Friday (6). */
  friday: 6,
  /** Saturday (7). */
  saturday: 7,
} as const;
