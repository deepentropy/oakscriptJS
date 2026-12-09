# Function Inventory - OakScriptJS

This document tracks the implementation status of all PineScript v6 functions against the official PineScript v6 language reference.

**Last Updated:** 09/11/2026 (v0.17.1)

## Architecture Overview

OakScriptJS is a **simplified PineScript-like library** providing:

1. **Core Functions** (array-based): Pure calculation functions from `ta.*`, `math.*`, `array.*`, etc.
2. **Series Class**: Lazy evaluation with method chaining (`close.sub(open)`)
   - **BarData**: Versioned wrapper for automatic cache invalidation
   - **materialize()**: Breaks closure chains for memory efficiency
3. **TA-Series Wrappers**: Series-based wrappers around core TA functions
4. **Script API** (`oakscriptjs/script`): flat PineScript-style authoring —
   `indicator()`, `input.*`, `plot`/`hline`/`fill`, the Tier 1 outputs
   (`plotshape`/`plotchar`/`bgcolor`/`barcolor`), `plotcandle`/`plotbar`, `alertcondition`, and
   `eachBar()` for per-bar stateful logic. See the [Script API section](#script-api-oakscriptjsscript).
5. **Metadata Types**: Type definitions for indicator results (plots, hlines, fills, markers, bar colors, candles,
   labels, lines, boxes, linefills, polylines, tables)

**No DSL Layer**: This library focuses on the computational core. For ready-to-use indicators, see the [`lightweight-charts-indicators`](https://www.npmjs.com/package/lightweight-charts-indicators) package.

## Summary

**Official PineScript v6 reference:** 457 function doc files across ~20 namespaces.

### In-Scope Namespaces

| Namespace | Official Functions | Implemented | Not Implemented | Completion % |
|-----------|-------------------|-------------|-----------------|--------------|
| **ta** | 59 | 59 (+2 custom) | 0 | 100% |
| **math** | 24 | 24 | 0 | 100% |
| **array** | 55 | 55 (+1 custom) | 0 | 100% |
| **matrix** | 50 | 50 (+1 custom) | 0 | 100% |
| **str** | 18 | 18 (+4 custom) | 0 | 100% |
| **time + timeframe** | 5 | 5 (+2 custom) | 0 | 100% |
| **color** | 7 | 7 (+1 custom) | 0 | 100% |
| **line** | 21 | 21 | 0 | 100% |
| **box** | 29 | 28 | 1 | 96.6% |
| **label** | 21 | 21 | 0 | 100% |
| **linefill** | 5 | 5 | 0 | 100% |
| **chartPoint** | 5 | 5 | 0 | 100% |
| **polyline** | 2 | 2 (+1 custom) | 0 | 100% |
| **table** | 22 | 22 | 0 | 100% |
| **map** | 11 | 11 | 0 | 100% |
| **TOTAL** | **334** | **333** | **1** | **99.7%** |

### Out-of-Scope Namespaces (Platform/Rendering/Data)

These namespaces exist in the official PineScript v6 reference but are outside the library's computational scope:

| Namespace | Official Functions | Reason |
|-----------|-------------------|--------|
| **strategy** | 47 | Order execution engine: the script API has `strategy()` and the `strategy.*` API, forwarded to an engine the host supplies |
| **input** | 13 | UI/platform interaction — 9 provided by the script API (`input.int/float/bool/string/color/source/timeframe/session/time`) |
| **request** | 10 | External data fetching — `request.security` (chart symbol on higher timeframes, Heikin Ashi, and other symbols with bars given by the host), `request.security_lower_tf`, `request.seed` (a seed data series, as the symbol `ChartContext.seedSymbol(source, symbol)`, #205), `request.dividends`, `request.splits` and `request.earnings` (events given by the host, #211) are in the script API |
| **ticker** | 9 | Symbol/ticker construction |
| **log** | 3 | Runtime logging |
| **syminfo** | 2 | Platform symbol metadata: the 40 `syminfo.*` variables read the chart context in the script API (#211) |
| **Standalone** | ~34 | Mixed: `na`, `nz`, time helpers, type constructors, etc. The script API provides `indicator`, `plot`, `hline`, `fill`, `plotshape`, `plotchar`, `plotarrow`, `plotcandle`, `plotbar`, `bgcolor`, `barcolor`, `alertcondition`, `alert` |
| **TOTAL** | **~118** | -- |

---

## ta (Technical Analysis)

### Implemented (59 official + 2 custom = 61 functions)

1. `alma()` - Arnaud Legoux Moving Average
2. `atr()` - Average True Range
3. `barssince()` - Number of bars since condition was true
4. `bb()` - Bollinger Bands
5. `bbw()` - Bollinger Bands Width
6. `cci()` - Commodity Channel Index
7. `change()` - Difference between current and previous value
8. `cmo()` - Chande Momentum Oscillator
9. `cog()` - Center of Gravity
10. `correlation()` - Correlation coefficient between two series
11. `cross()` - Detects when two series cross
12. `crossover()` - Detects when series1 crosses over series2
13. `crossunder()` - Detects when series1 crosses under series2
14. `cum()` - Cumulative sum
15. `dev()` - Mean absolute deviation
16. `dmi()` - Directional Movement Index
17. `ema()` - Exponential Moving Average
18. `falling()` - Tests if series is falling
19. `highest()` - Highest value over a period
20. `highestbars()` - Offset to the highest value
21. `hma()` - Hull Moving Average
22. `ichimoku()` - Ichimoku Kinko Hyo (custom, not in official PineScript v6)
23. `kc()` - Keltner Channels
24. `kcw()` - Keltner Channels Width
25. `linreg()` - Linear regression
26. `lowest()` - Lowest value over a period
27. `lowestbars()` - Offset to the lowest value
28. `macd()` - Moving Average Convergence Divergence
29. `max()` - Maximum of two values
30. `median()` - Median value over a period
31. `mfi()` - Money Flow Index
32. `min()` - Minimum of two values
33. `mode()` - Mode (most frequently occurring value)
34. `mom()` - Momentum
35. `percentile_linear_interpolation()` - Percentile using linear interpolation
36. `percentile_nearest_rank()` - Percentile using nearest rank
37. `percentrank()` - Percent rank over a period
38. `pivot_point_levels()` - Pivot point levels (Traditional, Fibonacci, Woodie, Classic, DM, Camarilla); array API only (`taCore.pivot_point_levels`)
39. `pivothigh()` - Detects pivot high points
40. `pivotlow()` - Detects pivot low points
41. `range()` - High-Low Range
42. `rci()` - Rank Correlation Index (Spearman's rank correlation)
43. `rising()` - Tests if series is rising
44. `rma()` - Relative Moving Average (exponential moving average with alpha = 1 / length)
45. `roc()` - Rate of Change
46. `rsi()` - Relative Strength Index; `rsi(x, y)` with two series (PineScript v4) too
47. `sar()` - Parabolic SAR
48. `sma()` - Simple Moving Average (also with a series length)
49. `stdev()` - Standard deviation (also with a series length)
50. `stoch()` - Stochastic oscillator
51. `supertrend()` - SuperTrend indicator
52. `swma()` - Symmetrically Weighted Moving Average
53. `tr()` - True Range
54. `tsi()` - True Strength Index (in [-1, 1])
55. `valuewhen()` - Returns value when condition was true
56. `variance()` - Variance (also with a series length)
57. `vwap()` - Volume Weighted Average Price
58. `vwma()` - Volume Weighted Moving Average
59. `wma()` - Weighted Moving Average
60. `wpr()` - Williams %R
61. `zigzag()` - ZigZag indicator (custom, not in official PineScript v6)

### Built-in variables

`ta.obv`, `ta.pvt`, `ta.accdist`, `ta.nvi`, `ta.pvi`, `ta.iii`, `ta.wad`, `ta.wvad`: context-bound Series in
the script API (`ta.obv`), functions of the bars in `ta` (`ta.obv(bars)`) and of the columns in `taCore`
(`taCore.obv(close, volume)`). `ta.tr` is a function (`ta.tr(handle_na)`). `fixnan()` is a top-level function. In the script API `na(x)` and
`nz(x, replacement)` take a Series too (`na` gives a Series of 1 / 0; the replacement is a number or a Series).

### Not Implemented (0 official functions)

All 59 official ta functions are implemented. `ichimoku()` and `zigzag()` are custom additions beyond the official API.

---

## math (Mathematics)

### Implemented (24 functions)

1. `abs()` - Absolute value
2. `acos()` - Arc cosine (inverse cosine)
3. `asin()` - Arc sine (inverse sine)
4. `atan()` - Arc tangent (inverse tangent)
5. `avg()` - Average of arguments
6. `ceil()` - Ceiling (round up)
7. `cos()` - Cosine
8. `exp()` - Exponential (e^x)
9. `floor()` - Floor (round down)
10. `log()` - Natural logarithm (ln)
11. `log10()` - Base-10 logarithm
12. `max()` - Maximum of arguments
13. `min()` - Minimum of arguments
14. `pow()` - Power (x^y)
15. `random()` - Random number (with a seed: the PineScript sequence)
16. `round()` - Round to nearest integer or precision
17. `round_to_mintick()` - Round to nearest tick size
18. `sign()` - Sign of number (-1, 0, 1)
19. `sin()` - Sine
20. `sqrt()` - Square root
21. `sum()` - Sum over a series/window (also with a series length)
22. `tan()` - Tangent
23. `todegrees()` - Convert radians to degrees
24. `toradians()` - Convert degrees to radians

**Constants:** `pi`, `e`, `phi`, `rphi`

### Not Implemented (0 functions)

All 24 official math functions are implemented. `constant()` is a custom addition: the value PineScript gives to a
constant expression (16 decimals from 0.001 up).

---

## array (Array Operations)

### Implemented (55 official + 1 custom = 56 functions)

1. `abs()` - Absolute values of elements
2. `avg()` - Average of array elements
3. `binary_search()` - Binary search for value
4. `binary_search_leftmost()` - Binary search returning leftmost index
5. `binary_search_rightmost()` - Binary search returning rightmost index
6. `clear()` - Remove all elements
7. `concat()` - Concatenate two arrays
8. `copy()` - Create a shallow copy
9. `covariance()` - Covariance of two arrays
10. `every()` - Test if all elements satisfy condition
11. `fill()` - Fill array with value
12. `first()` - Get first element
13. `from()` - Create array from existing one
14. `get()` - Get element at index
15. `includes()` - Check if array contains value
16. `indexof()` - Find first index of value
17. `insert()` - Insert value at index
18. `join()` - Join elements into string
19. `last()` - Get last element
20. `lastindexof()` - Find last index of value
21. `max()` - Maximum value in array
22. `median()` - Median value in array
23. `min()` - Minimum value in array
24. `mode()` - Most frequent value in array
25. `new_array()` - Create new array (custom generic wrapper, not in official API)
26. `new_bool()` - Create new boolean array
27. `new_box()` - Create new box array
28. `new_color()` - Create new color array
29. `new_float()` - Create new float array
30. `new_int()` - Create new int array
31. `new_label()` - Create new label array
32. `new_line()` - Create new line array
33. `new_linefill()` - Create new linefill array
34. `new_table()` - Create new table array
35. `new_string()` - Create new string array
36. `newtype()` - Create array of user-defined type (placeholder)
37. `percentile_linear_interpolation()` - Percentile using linear interpolation
38. `percentile_nearest_rank()` - Percentile using nearest rank
39. `percentrank()` - Percent rank of value in array
40. `pop()` - Remove and return last element
41. `push()` - Add element to end
42. `range()` - Difference between max and min
43. `remove()` - Remove element at index
44. `reverse()` - Reverse array in place
45. `set()` - Set element at index
46. `shift()` - Remove and return first element
47. `size()` - Get array length
48. `slice()` - Get sub-array
49. `some()` - Test if any element satisfies condition
50. `sort()` - Sort array in place
51. `sort_indices()` - Get indices that would sort the array
52. `standardize()` - Standardize array (z-score normalization)
53. `stdev()` - Standard deviation of array
54. `sum()` - Sum of array elements (skips na)
55. `unshift()` - Add element to beginning
56. `variance()` - Variance of array

### Not Implemented (0 functions)

---

## matrix (Matrix Operations)

### Implemented (50 official + 1 custom = 51 functions)

**Phase 1 - Foundation:**
1. `new_matrix()` - Create new matrix (custom wrapper, official API uses `matrix.newtype`)
2. `get()` - Get element at position
3. `set()` - Set element at position
4. `rows()` - Get number of rows
5. `columns()` - Get number of columns
6. `elements_count()` - Total number of elements
7. `row()` - Get row as array
8. `col()` - Get column as array
9. `copy()` - Create a deep copy
10. `fill()` - Fill matrix with value
11. `is_square()` - Test if square
12. `is_zero()` - Test if zero matrix
13. `is_binary()` - Test if binary

**Phase 2 - Manipulation (Row/Column Operations):**
14. `add_row()` - Add row to matrix
15. `add_col()` - Add column to matrix
16. `remove_row()` - Remove row from matrix
17. `remove_col()` - Remove column from matrix
18. `swap_rows()` - Swap two rows
19. `swap_columns()` - Swap two columns

**Phase 2 - Manipulation (Matrix Transformations):**
20. `transpose()` - Matrix transpose
21. `concat()` - Concatenate matrices
22. `submatrix()` - Extract submatrix
23. `reshape()` - Reshape matrix
24. `reverse()` - Reverse matrix
25. `sort()` - Sort matrix by column

**Phase 2 - Manipulation (Element-wise Arithmetic):**
26. `sum()` - Matrix addition (matrix or scalar)
27. `diff()` - Matrix subtraction (matrix or scalar)

**Phase 2 - Manipulation (Statistical Functions):**
28. `avg()` - Average of all elements
29. `min()` - Minimum element
30. `max()` - Maximum element
31. `median()` - Median element
32. `mode()` - Mode (most frequent element)
33. `trace()` - Matrix trace (sum of diagonal)

**Phase 2 - Manipulation (Boolean Checks):**
34. `is_diagonal()` - Test if diagonal matrix
35. `is_identity()` - Test if identity matrix
36. `is_symmetric()` - Test if symmetric
37. `is_antisymmetric()` - Test if antisymmetric (skew-symmetric)
38. `is_triangular()` - Test if triangular
39. `is_antidiagonal()` - Test if antidiagonal
40. `is_stochastic()` - Test if stochastic

**Phase 3 - Linear Algebra:**
41. `mult()` - Matrix multiplication (matrix x matrix, matrix x scalar, matrix x vector)
42. `pow()` - Matrix power using repeated squaring
43. `det()` - Determinant using LU decomposition with partial pivoting
44. `inv()` - Matrix inverse using Gauss-Jordan elimination
45. `pinv()` - Moore-Penrose pseudo-inverse for any matrix shape
46. `rank()` - Matrix rank via row echelon form
47. `eigenvalues()` - Eigenvalues using QR algorithm
48. `eigenvectors()` - Eigenvectors using inverse iteration
49. `kron()` - Kronecker (tensor) product
50. `newtype()` - Create matrix of user-defined type

### Not Implemented (0 official functions)

All 50 official matrix functions are implemented. `new_matrix()` is a custom convenience wrapper.

---

## str (String Operations)

### Implemented (18 official + 4 custom = 22 functions)

1. `charAt()` - Get character at index (custom addition)
2. `concat()` - Concatenate strings (custom addition)
3. `contains()` - Check if string contains substring
4. `endswith()` - Check if string ends with suffix
5. `format()` - Format string with arguments
6. `format_time()` - Format timestamp with PineScript format specifiers
7. `length()` - Get string length
8. `lower()` - Convert to lowercase
9. `match()` - Match regular expression
10. `pos()` - Find position of substring
11. `repeat()` - Repeat string N times with optional separator
12. `replace()` - Replace first occurrence
13. `replace_all()` - Replace all occurrences
14. `split()` - Split string into array
15. `startswith()` - Check if string starts with prefix
16. `substring()` - Extract substring
17. `tonumber()` - Convert string to number
18. `tostring()` - Convert value to string
19. `trim()` - Remove whitespace from both ends
20. `trimLeft()` - Remove whitespace from left (custom addition)
21. `trimRight()` - Remove whitespace from right (custom addition)
22. `upper()` - Convert to uppercase

### Not Implemented (0 functions)

All 18 official str functions are implemented.

---

## time + timeframe (Time Operations)

All calendar functions take an explicit `timezone`: UTC/GMT offset notation (`"UTC-5"`, `"GMT+0530"`)
or an IANA name (`"America/New_York"`). The PineScript default (exchange time zone) is not available.

### Implemented

1. `timestamp(dateString)` - RFC 2822 / ISO 8601 date string, GMT+0 when no time zone is given
2. `timestamp(timezone, year, month, day, hour?, minute?, second?)` - calendar fields in a time zone
3. `timestamp(year, month, day, hour?, minute?, second?)` - calendar fields in the host time zone (PineScript: exchange time zone)
4. `year()`, `month()`, `dayofmonth()`, `dayofweek()`, `weekofyear()`, `hour()`, `minute()`, `second()` - `(time, timezone)`;
   an na time gives the fields of time 0 in the time zone (`year(na)` is 1970 in UTC, 1969 in America/New_York)
5. `timeframe.in_seconds(timeframe)` - timeframe string to seconds (1M = 2,628,003 s)
6. `timeframe.from_seconds(seconds)` - seconds to timeframe string
7. `inSession(time, session, timezone)` - custom: the session test of `time(timeframe, session, timezone)`
8. `now()` - custom addition for convenience

`weekofyear()` uses ISO 8601 weeks (Monday start, week 1 contains the first Thursday). The PineScript
reference does not define the rule.

9. `time(timeframe, session, timezone)`, `time_close(...)`, `timeframe.change(tf)`, `time_tradingday`, `session.*`,
   `timeframe.*` variables, every `syminfo.*` variable (#211) - script API, with the chart
   context of `executeScript` (chart timeframe, exchange time zone, session in the symbol session format, symbol
   properties)

### Not Implemented

None.

---

## color (Color Operations)

### Implemented (7 official + 1 custom = 8 functions)

1. `b()` - Extract blue component
2. `from_gradient()` - Create color from gradient between two colors (script API: Series arguments give one colour per bar)
3. `from_hex()` - Create color from hex string (custom addition, not in official API)
4. `g()` - Extract green component
5. `new()` - Create new color with transparency (aliased as `new_color`)
6. `r()` - Extract red component
7. `rgb()` - Create RGB color
8. `t()` - Extract transparency component

**Constants:** All standard PineScript color constants are implemented (red, green, blue, yellow, etc.)

### Not Implemented (0 official functions)

All 7 official color functions are implemented.

---

## line (Line Drawing Objects)

### Implemented (21 official + `all()`)

**Core Functions:**
1. `new()` - Create new line with coordinates
2. `get_price()` - Price at a bar index, the line extended on both sides (as PineScript, whatever `extend`)
3. `get_x1()` - Get first x coordinate
4. `get_y1()` - Get first y coordinate
5. `get_x2()` - Get second x coordinate
6. `get_y2()` - Get second y coordinate
7. `copy()` - Create copy of line
8. `delete()` - Delete line (no-op in JS)

**Setters:**
9. `set_x1()` - Set first x coordinate
10. `set_y1()` - Set first y coordinate
11. `set_x2()` - Set second x coordinate
12. `set_y2()` - Set second y coordinate
13. `set_xy1()` - Set first point coordinates
14. `set_xy2()` - Set second point coordinates
15. `set_xloc()` - Set x location mode and coordinate
16. `set_extend()` - Set line extension mode
17. `set_color()` - Set line color
18. `set_style()` - Set line style
19. `set_width()` - Set line width
20. `set_first_point()` - Set first point via chart.point object
21. `set_second_point()` - Set second point via chart.point object
22. `all()` - Live lines in creation order (PineScript `line.all`)

All drawing namespaces keep a registry of live objects (`all()`; `line.all` in the script API):
creation order, a working `delete`, and automatic deletion of the oldest objects above `max_*_count + 5`,
as in PineScript.

### Not Implemented (0 functions)

---

## box (Box Drawing Objects)

### Implemented (28 official + `all()`)

**Core Functions:**
1. `new()` - Create new box with coordinates
2. `get_left()` - Get left border coordinate
3. `get_top()` - Get top border price
4. `get_right()` - Get right border coordinate
5. `get_bottom()` - Get bottom border price
6. `copy()` - Create copy of box
7. `delete()` - Delete box (no-op in JS)

**Coordinate Setters:**
8. `set_left()` - Set left border
9. `set_top()` - Set top border
10. `set_right()` - Set right border
11. `set_bottom()` - Set bottom border
12. `set_lefttop()` - Set left-top corner
13. `set_rightbottom()` - Set right-bottom corner
14. `set_top_left_point()` - Set top-left point
15. `set_bottom_right_point()` - Set bottom-right point
16. `set_extend()` - Set extension mode

**Styling Setters:**
17. `set_border_color()` - Set border color
18. `set_border_width()` - Set border width
19. `set_border_style()` - Set border style
20. `set_bgcolor()` - Set background color

**Text Setters:**
21. `set_text()` - Set box text content
22. `set_text_size()` - Set text size
23. `set_text_color()` - Set text color
24. `set_text_halign()` - Set horizontal alignment
25. `set_text_valign()` - Set vertical alignment
26. `set_text_wrap()` - Set text wrapping
27. `set_text_font_family()` - Set text font
28. `set_text_formatting()` - Set text formatting (`text.format_bold`, `text.format_italic`)
29. `set_top_left_point()` / `set_bottom_right_point()` - Set corners via chart.point objects
30. `all()` - Live boxes in creation order (PineScript `box.all`)

### Not Implemented (1 function)

1. `set_xloc()` - Set x-location mode and update left/right borders

---

## label (Label Drawing Objects)

### Implemented (21 official + `all()`)

**Core Functions:**
1. `new()` - Create new label
2. `get_x()` - Get x coordinate
3. `get_y()` - Get y coordinate
4. `get_text()` - Get text content
5. `copy()` - Create copy of label
6. `delete()` - Delete label (no-op in JS)

**Position Setters:**
7. `set_x()` - Set x coordinate
8. `set_y()` - Set y coordinate
9. `set_xy()` - Set both coordinates
10. `set_xloc()` - Set x location mode
11. `set_yloc()` - Set y location mode

**Content Setters:**
12. `set_text()` - Set text content
13. `set_tooltip()` - Set tooltip text

**Styling Setters:**
14. `set_color()` - Set label color
15. `set_textcolor()` - Set text color
16. `set_style()` - Set label style
17. `set_size()` - Set label size
18. `set_textalign()` - Set text alignment
19. `set_text_font_family()` - Set text font
20. `set_point()` - Set label position via chart.point object
21. `set_text_formatting()` - Set text formatting (`text.format_bold`, `text.format_italic`)
22. `all()` - Live labels in creation order (PineScript `label.all`)

### Not Implemented (0 functions)

---

## linefill (Linefill Drawing Objects)

### Implemented (5 functions)

1. `new()` - Create new linefill between two lines
2. `get_line1()` - Get first line reference
3. `get_line2()` - Get second line reference
4. `set_color()` - Set fill color
5. `delete()` - Delete linefill
6. `all()` - Live linefills in creation order (PineScript `linefill.all`); a linefill is also deleted by `line.delete` of one of its lines

### Not Implemented (0 functions)

All 5 official linefill functions are implemented.

---

## chartPoint (Chart Point Objects)

### Implemented (5 functions)

1. `new()` - Create a new chart point with time, index, and price coordinates
2. `from_time()` - Create a chart point from timestamp and price
3. `from_index()` - Create a chart point from bar index and price
4. `copy()` - Create a copy of a chart point
5. `now()` - Chart point of the current bar (script API `chart.point.now(price?)`, inside `eachBar()`; price defaults to `close`)

### Not Implemented (0 functions)

---

## polyline (Polyline Drawing Objects)

### Implemented (2 official + 1 custom = 3 functions)

1. `new()` - Create a new polyline connecting multiple chart points
2. `delete()` - Delete a polyline
3. `get_all()` - Get all active polylines (custom addition, not in official API)
4. `all()` - Live polylines in creation order (PineScript `polyline.all`)

### Not Implemented (0 official functions)

All 2 official polyline functions are implemented.

**Note:** `curved` is passed to the renderer in `result.polylines` (`curved: true`).

---

## table (Table Drawing Objects)

### Implemented (22 official + `all`)

1. `new()` - Create a table at a `position.*` (columns, rows, bgcolor, frame and border colour / width, force_overlay)
2. `cell()` - Define a cell (text, width, height, text colour / alignment / size, bgcolor, tooltip, font, formatting)
3. `cell_set_text()`, `cell_set_width()`, `cell_set_height()`, `cell_set_text_color()`, `cell_set_text_halign()`,
   `cell_set_text_valign()`, `cell_set_text_size()`, `cell_set_bgcolor()`, `cell_set_tooltip()`,
   `cell_set_text_font_family()`, `cell_set_text_formatting()` - Change one property of a cell (11 functions)
4. `merge_cells()` - Merge a range of cells
5. `clear()` - Remove a range of cells
6. `set_position()`, `set_bgcolor()`, `set_frame_color()`, `set_frame_width()`, `set_border_color()`,
   `set_border_width()` - Change the table (6 functions)
7. `delete()` - Delete the table
8. `all()` - Live tables in creation order (PineScript `table.all`)

A column or row outside the table throws, as PineScript stops the script. Tables have no getters; the script API
returns the live tables in `result.tables`. `position.*` and `text.align_*` / `text.wrap_*` constants are provided.

---

## map (Map/Dictionary Operations)

### Implemented (11 functions)

1. `new_map()` - Create a new map (PineScript `map.new<keyType, valueType>()`)
2. `put()` - Add or update a key-value pair; returns the previous value or `undefined` (`na`)
3. `put_all()` - Add all key-value pairs from another map
4. `get()` - Get value by key (`undefined` when missing)
5. `contains()` - Check if map contains a key
6. `remove()` - Remove a key-value pair; returns the removed value or `undefined`
7. `size()` - Get number of entries
8. `clear()` - Remove all key-value pairs
9. `keys()` - Get array of all keys (insertion order)
10. `values()` - Get array of all values (insertion order)
11. `copy()` - Create a shallow copy

A map is a JS `Map`: insertion order, exact key equality, the return values and the 50,000-pair limit
follow PineScript.

### Not Implemented (0 functions)

**Note:** Maps are a core data structure in PineScript v6, useful for key-value lookups in computational contexts (e.g., symbol-to-weight mappings, level tracking).

---

## Script API (`oakscriptjs/script`)

The script entry provides the PineScript-style authoring surface. These are not
`ta.*`-style calculation functions; they are declarations collected by
`executeScript(body, bars, inputs)`.

### Declarations

| Function | Status | Notes |
|----------|--------|-------|
| `indicator()` | Implemented | title, shorttitle, overlay (default false, as Pine), precision, format, scale, max_*_count |
| `input.int/float/bool/string/color/source/price` | Implemented | declares AND returns the current value; `input.source` returns a Series (default `close` or `"close"`); `input.price` declares `InputConfig.type` `'price'` (a number) |
| `input.timeframe/session/time` | Implemented | timeframe and session strings, time in UNIX ms; the default is returned as written (`""` is the chart timeframe) |
| `input.text_area` | Implemented | multi-line string (`InputConfig.type` `'text_area'`, display `none` by default) |
| `enum`, `input.enum` | Implemented | `defineEnum({ name: title })` makes the enum (fields compare with `===`, `String()` is the title); `input.enum` declares `InputConfig.type` `'enum'` with the field names as `options` and their `optionsTitles`, stores the name and returns the field |
| `input.int/float` `options` | Implemented | a list of numbers (`InputConfig.options`) |
| input options | Implemented | every `input.*` kind: `group`, `inline`, `tooltip`, `confirm`, `display`, `active`, copied to `InputConfig`; `isInputActive()` evaluates `active`; the title in the options object or every argument named (`{ defval, title, ... }`); an unknown name throws |
| `plot()` | Implemented | static or per-bar color, style, linestyle, linewidth, histbase, offset, force_overlay; `plot.style_*`, `plot.linestyle_*` constants; a number plots a flat line (`plot(50)`) |
| `hline()` | Implemented | static level, color, linestyle (default dashed), linewidth; `hline.style_*` constants |
| `fill()` | Implemented | plot-to-plot or hline-to-hline |
| `plotshape()` | Implemented | per-bar marker; style, location, color, text, size, offset, tooltip, force_overlay |
| `plotchar()` | Implemented | per-bar character marker; force_overlay |
| `plotarrow()` | Implemented | up / down arrow per bar by the sign of the value; colorup, colordown, minheight, maxheight, offset, force_overlay; `arrowConfig` + `result.arrows` |
| `bgcolor()` | Implemented | per-bar background color (static or `color.when` array), offset, force_overlay |
| `barcolor()` | Implemented | per-bar candle color override |
| `plotcandle()` | Implemented | candles from open / high / low / close (no candle on a bar with an na value); static or per-bar color, wickcolor, bordercolor, display, force_overlay; `candleConfig` + `result.plotCandles` |
| `plotbar()` | Implemented | OHLC bars; static or per-bar color, display, force_overlay; `candleConfig` + `result.plotBars` |
| `alertcondition()` | Implemented | collected for the host alert engine |
| `alert()` | Implemented | calls per bar (message, `alert.freq_*`) collected for the host alert engine |
| `log.info()` / `log.warning()` / `log.error()` | Implemented | messages per bar (level, text, script line) in `result.logs` for the host's logs panel |
| constants | Implemented | `shape.*`, `location.*`, `size.*`, `xloc.*`, `yloc.*`, `extend.*`, `display.*`, `format.*`, `font.family_*`, `scale.*`, `order.*`, `currency.*`, `adjustment.*`, `label.style_*`, `line.style_*`, `dayofweek.*` (the strings / numbers the functions take) |
| `bar_index`, `last_bar_index` | Implemented | Series (in a bar loop: `c.i`, `c.n - 1`) |
| `calc.*`, `color.fade` | Added | not in Pine: plain-English names (`calc.average`, `calc.crossesAbove`, `calc.percentChange`...) beside `ta.*`; `color.fade(c, 0..1)` |
| `formula()`, `evaluateFormula()` | Added | not in Pine: a calculation as text, parsed (not run as code), with the functions of `FORMULA_FUNCTIONS` |
| `indicator(pane)`, input `id`, palette, plot ids | Added | not in Pine: `pane: 'price' \| 'separate' \| 'auto'`; `input.*(..., { id })`; `ScriptOptions.palette` / `plotIds: 'title'` |
| `defineIndicatorFromJson()` | Added | not in Pine: an indicator in JSON (`checkIndicatorJson`, `indicatorBodyFromJson`) |
| `defineIndicator()` | Added | not in Pine: a script body as a ready-to-use indicator (`metadata`, `inputConfig`, `defaultInputs`, `plotConfig`, `hlineConfig`..., `calculate`, `createRun`, `run`); strict mode on by default |
| strict mode | Added | not in Pine: `executeScript(..., { strict: true })` throws a `ScriptError` with a plain message for an unknown input name, an input value of the wrong type / range / options, an unknown option of `plot`, `hline`, `plotshape`, `plotchar`, `bgcolor`, `barcolor`, a text that is not a colour; `ScriptRunResult.warnings` lists the drawings deleted over their maximum count |
| `xloc.pane` | Added | not in Pine: the x coordinates of a line, box, label or polyline are percents of the pane's width (0 left edge, 100 right edge): the drawing stays in place while the user scrolls and zooms |
| `yloc.pane` | Added | not in Pine: the y coordinates of a line, box, label or polyline are percents of the pane's height (0 bottom edge, 100 top edge), with any xloc: the drawing stays at that height while the price scale moves and is left out of the autoscale |
| drawing arguments | Implemented | named arguments (an object after the positional ones, Pine names) for `label.new`, `line.new`, `box.new`, `table.new`, `table.cell`, `polyline.new`, `linefill.new`; a Series argument in a bar loop is its value on the current bar |
| `strategy.opentrades.*(i)` / `strategy.closedtrades.*(i)` | Different | `strategy.opentrades` / `strategy.closedtrades` are the counts; the trades are `strategy.opentrade(i)` / `strategy.closedtrade(i)` |

### Per-bar execution

| Function | Status | Notes |
|----------|--------|-------|
| `eachBar(fn)` | Implemented | runs `fn(c)` once per bar; native JS operators, closure `var`-state, `c.get(src, k)` history, `c.prev(k)` self-reference, `c.i` bar_index |
| `persist(initial)` | Implemented | PineScript `var` kept by the runtime (`.value`), put back by incremental runs (#196) |
| `createScriptRun(body, inputs, chart, options)` | Implemented | host side: `update(bars)` calculates the newest bars only on a live update (same results as a full run, #196); drawings of one `eachBar` block and strategies whose engine has `save()` / `restore()` resumed; full runs for `request.security`, `varip`, `timenow`, `last_bar_index`, `math.random`, state outside `persist()` (`fullRunReason`) |
| `executeIntrabar(body, bars, inputs, chart, options)` | Implemented | host side: a strategy run again inside a history bar (ticks, order fills), variables rolled back, `varip` kept; resumed from the previous intrabar run of the backtest, same order calls as the full replay (#206); `IntrabarUpdate` / `recorder.intrabarFullRunReason`, `resume: false` |
| `seriesOf(values)` | Implemented | wraps a side-output array as a Series |
| `chart.left_visible_bar_time`, `chart.right_visible_bar_time` | Implemented | ms, from `ChartContext.leftVisibleBarTime / rightVisibleBarTime` (default: the first / last bar); `ScriptRunResult.usesVisibleRange` tells the host that the script read them |
| `chart.is_standard`, `is_heikinashi`, `is_renko`, `is_kagi`, `is_linebreak`, `is_pnf`, `is_range` | Implemented | from `ChartContext.chartType` (default: standard) |
| `barstate.*` | Implemented | isfirst, islast, ishistory, isrealtime, isnew, isconfirmed, islastconfirmedhistory (1 / 0 Series); the last bar state comes from `ChartContext.lastBarConfirmed / realtime / lastBarNew` |
| `callsite.*` | Implemented | per-call history of `ta.*` calls in `if` blocks and lazy `and` / `or` operands: `whenCalled`, `crossover`, `crossunder`, `crossoverByBar` / `crossunderByBar` (several calls on one bar, as in a `for` loop), `cross`, `barssince`, `lowest`, `highest` (also for a series length), `lowestByBar`, `highestByBar`, `linreg` (history kept by bar), `sum`, `sma`, `stdev` (calls in a loop, one or several lengths) |
| `taStep.*` | Implemented | `ta.*` one bar at a time, `step` / `commit` (live updates of the forming bar, #196): `sum`, `sma`, `variance`, `stdev`, `ema`, `rma`, `wma`, `change`, `mom`, `roc`, `rsi`, `cum`, `barssince`, `valuewhen`, `crossover`, `crossunder`, `cross`, `tr`, `atr`, `obv`, `highest`, `lowest`, `macd`, `bb`, `vwma`, `stoch`, `hma`, `dev`, `cci`, `mfi`, `dmi`, `linreg`, `percentrank`, `median`, `correlation`, `wpr`, `supertrend`; the same doubles as `taCore` |

### Run result (`IndicatorResult`)

`plots` (keyed by id), optional `hlines`, `fills`, and the output data:
`markers` (`MarkerData[]`), `arrows` (`ArrowData[]`), `bgColors` (`BgColorData[]`), `barColors` (`BarColorData[]`),
`plotCandles` / `plotBars` (keyed by id), and the drawings alive after the last bar: `labels`, `lines`, `boxes`,
`linefills`, `polylines`, `tables` (x coordinates as bar times, future bars extrapolated).

---

## All Not-Implemented Functions (Summary)

| # | Namespace | Function | Description |
|---|-----------|----------|-------------|
| ~~1~~ | ~~array~~ | ~~`new_table()`~~ | ~~Implemented~~ |
| ~~2~~ | ~~str~~ | ~~`repeat()`~~ | ~~Implemented~~ |
| ~~3~~ | ~~time~~ | ~~`time_close()`~~ | ~~Implemented (script API)~~ |
| ~~4~~ | ~~timeframe~~ | ~~`change()`~~ | ~~Implemented (script API)~~ |
| ~~5~~ | ~~timeframe~~ | ~~`from_seconds()`~~ | ~~Implemented~~ |
| ~~6~~ | ~~timeframe~~ | ~~`in_seconds()`~~ | ~~Implemented~~ |
| ~~7~~ | ~~line~~ | ~~`set_first_point()`~~ | ~~Implemented~~ |
| ~~8~~ | ~~line~~ | ~~`set_second_point()`~~ | ~~Implemented~~ |
| ~~9~~ | ~~box~~ | ~~`set_text_formatting()`~~ | ~~Implemented~~ |
| ~~10~~ | ~~box~~ | ~~`set_xloc()`~~ | ~~Implemented~~ |
| ~~11~~ | ~~label~~ | ~~`set_point()`~~ | ~~Implemented~~ |
| ~~12~~ | ~~label~~ | ~~`set_text_formatting()`~~ | ~~Implemented~~ |
| ~~13~~ | ~~chartPoint~~ | ~~`now()`~~ | ~~Implemented~~ |
| ~~14~~ | ~~map~~ | ~~`clear()`~~ | ~~Implemented~~ |
| ~~15~~ | ~~map~~ | ~~`contains()`~~ | ~~Implemented~~ |
| ~~16~~ | ~~map~~ | ~~`copy()`~~ | ~~Implemented~~ |
| ~~17~~ | ~~map~~ | ~~`get()`~~ | ~~Implemented~~ |
| ~~18~~ | ~~map~~ | ~~`keys()`~~ | ~~Implemented~~ |
| ~~19~~ | ~~map~~ | ~~`new()`~~ | ~~Implemented~~ |
| ~~20~~ | ~~map~~ | ~~`put()`~~ | ~~Implemented~~ |
| ~~21~~ | ~~map~~ | ~~`put_all()`~~ | ~~Implemented~~ |
| ~~22~~ | ~~map~~ | ~~`remove()`~~ | ~~Implemented~~ |
| ~~23~~ | ~~map~~ | ~~`size()`~~ | ~~Implemented~~ |
| ~~24~~ | ~~map~~ | ~~`values()`~~ | ~~Implemented~~ |

**Total: 1 official function not yet implemented across in-scope namespaces.**

---

## Custom Additions (Not in Official PineScript v6 API)

These functions are implemented in OakScriptJS but do not exist in the official PineScript v6 reference:

| Namespace | Function | Purpose |
|-----------|----------|---------|
| ta | `ichimoku()` | Ichimoku Kinko Hyo indicator |
| ta | `zigzag()` | ZigZag trend reversal indicator |
| array | `new_array()` | Generic array constructor |
| str | `charAt()` | Get character at index |
| str | `concat()` | Concatenate strings |
| str | `trimLeft()` | Trim left whitespace |
| str | `trimRight()` | Trim right whitespace |
| color | `from_hex()` | Create color from hex string |
| matrix | `new_matrix()` | Generic matrix constructor |
| polyline | `get_all()` | Get all active polylines |
| time | `inSession()` | Session test of `time(timeframe, session, timezone)` |
| time | `now()` | Current time helper |

---

## Notes

1. **Two API Levels**:
   - **Core TA** (`taCore`): Array-based functions like `taCore.sma(priceArray, 14)`
   - **TA-Series** (`ta`): Series-based wrappers like `ta.sma(closeSeries, 14)`

2. **Series Class**: The `Series` class provides lazy evaluation and method chaining. JavaScript has no operator overloading, so `(close - open) / (high - low)` is written `close.sub(open).div(high.sub(low))`; inside `eachBar()` the values are plain numbers and native operators work.

3. **Deterministic Random**: `math.random(min, max, seed)` gives the PineScript sequence of the seed, one number per call; two call sites with the same seed use `callsite.random(seed)`.

4. **Type-Specific Arrays**: `new_bool()`, `new_int()`, `new_float()`, `new_string()`, and drawing object arrays are type-specific wrappers around `new_array()`.

---

## Contributing

When implementing new functions:

1. Match PineScript v6 API signatures exactly
2. Add comprehensive JSDoc comments
3. Include examples in documentation
4. Add unit tests with expected outputs from PineScript
5. Update this inventory file
6. If the function accepts arrays, implement it in the core namespace (e.g., `src/ta/`)
7. Add a Series-based wrapper in `src/ta-series.ts` if the function is commonly used with Series

For questions about priorities or implementation details, see the PineScript v6 reference documentation.
