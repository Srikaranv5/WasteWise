"""WasteWise council report.

Turns the CSV from the Insights page (Download CSV) into a plain-English
summary that a city councillor or operations manager can read in a minute.

Usage:
    python scripts/report.py path/to/wastewise-comparison.csv
    python scripts/report.py        (uses the newest WasteWise CSV in Downloads)

Built with the basics from the Python workshop: variables, strings, loops and
if / elif / else. It uses only the standard library, so there is nothing to
install. Every number comes from the simulator, and the report says so.
"""

import csv
import sys
from pathlib import Path

# Metrics where a smaller number is the better outcome for the city.
# The others (waste collected, stops, stored and generated waste) are context.
LOWER_IS_BETTER = [
    "Distance traveled",
    "Estimated fuel",
    "Estimated tailpipe CO₂",
    "Estimated operating cost",
    "Overflow volume",
    "Overflow-bin-hours",
    "Modeled operating time",
    "Missed service requirements",
    "Urgent bins unassigned at dispatch",
]


def find_csv():
    """Return the CSV named on the command line, or the newest one in Downloads."""
    if len(sys.argv) > 1:
        return Path(sys.argv[1])

    newest = None
    for path in (Path.home() / "Downloads").glob("wastewise-comparison-*.csv"):
        if newest is None or path.stat().st_mtime > newest.stat().st_mtime:
            newest = path
    return newest


def format_number(value, unit):
    """Write 1950.62 CAD as '1,950.62 CAD' and a count of 618 as '618'."""
    if value == int(value):
        text = f"{int(value):,}"
    else:
        text = f"{value:,.2f}"

    if unit == "count":
        return text
    return f"{text} {unit}"


def describe_change(fixed, adaptive, change):
    """Put a percentage change into words, for example 'large drop (-49.1%)'."""
    if change is None:
        # The CSV says N/A when the fixed schedule's value is zero.
        if fixed == adaptive:
            return "no change"
        return "up from zero"
    if adaptive == 0 and fixed > 0:
        return "eliminated (-100%)"

    size = abs(change)
    if size >= 40:
        word = "large"
    elif size >= 10:
        word = "clear"
    elif size >= 1:
        word = "small"
    else:
        return f"about the same ({change:+.1f}%)"

    if change < 0:
        direction = "drop"
    else:
        direction = "rise"
    return f"{word} {direction} ({change:+.1f}%)"


def verdict(label, fixed, adaptive):
    """Say whether the adaptive policy did better or worse on this metric."""
    if label not in LOWER_IS_BETTER:
        return "context"
    elif adaptive < fixed:
        return "BETTER"
    elif adaptive > fixed:
        return "WORSE"
    else:
        return "same"


def main():
    # Labels such as CO₂ and Riverside–Leslieville need UTF-8 on every console.
    sys.stdout.reconfigure(encoding="utf-8")

    csv_path = find_csv()
    if csv_path is None:
        print("No WasteWise CSV found. Open Insights, click Download CSV, then run this again.")
        return 1
    if not csv_path.exists():
        print(f"Could not find {csv_path}")
        return 1

    # Read the file: a few header lines, a blank line, then the metric table.
    scenario = "Unknown scenario"
    area = "the pilot area"
    days = 0
    metrics = {}  # label -> (unit, fixed, adaptive, change)
    reading_table = False

    # utf-8-sig removes the byte order mark the app adds for spreadsheet tools.
    with open(csv_path, encoding="utf-8-sig", newline="") as file:
        for row in csv.reader(file):
            if not row:
                continue
            first = row[0].strip()

            if first == "Scenario":
                scenario = row[1]
            elif first == "Duration (simulated days)":
                days = int(row[1])
            elif first == "Pilot area":
                area = row[1]
            elif first == "Metric":
                reading_table = True
            elif reading_table and len(row) >= 5:
                unit = row[1]
                fixed = float(row[2])
                adaptive = float(row[3])
                if row[4] == "N/A":
                    change = None
                else:
                    change = float(row[4])
                metrics[first] = (unit, fixed, adaptive, change)

    if days == 0 or not metrics:
        print(f"{csv_path.name} does not look like a WasteWise comparison CSV.")
        return 1

    # Section 1: every metric, side by side.
    title = f"WasteWise report: {area}, {scenario}, {days} simulated days"
    print(title)
    print("=" * len(title))
    print("Simulated results. Traditional fixed schedule -> WasteWise adaptive.")
    print()

    better = 0
    worse = 0
    for label, (unit, fixed, adaptive, change) in metrics.items():
        result = verdict(label, fixed, adaptive)
        if result == "BETTER":
            better = better + 1
        elif result == "WORSE":
            worse = worse + 1

        before = format_number(fixed, unit)
        after = format_number(adaptive, unit)
        words = describe_change(fixed, adaptive, change)
        print(f"  {label:<36}{before:>14} -> {after:<14}{words:<26}{result}")

    # Section 2: the bottom line, scaled to one week so runs of any length compare.
    print()
    print("Bottom line")
    print(f"  {better} measures improved and {worse} got worse.")
    print("  Distance, fuel and CO₂ always move together: fuel and CO₂ are calculated from distance.")

    if "Estimated operating cost" not in metrics or "Overflow volume" not in metrics:
        print("  This CSV has no cost or overflow rows, so there is no bottom line.")
        return 0

    weeks = days / 7
    _, fixed_cost, adaptive_cost, _ = metrics["Estimated operating cost"]
    _, fixed_overflow, adaptive_overflow, overflow_change = metrics["Overflow volume"]
    extra_cost = adaptive_cost - fixed_cost
    overflow_prevented = fixed_overflow - adaptive_overflow
    cost_per_week = extra_cost / weeks

    if cost_per_week > 0.5:
        cost_text = f"costs about CAD {cost_per_week:,.0f} more per week"
    elif cost_per_week < -0.5:
        cost_text = f"saves about CAD {-cost_per_week:,.0f} per week"
    else:
        cost_text = "costs about the same"

    if overflow_change is None or overflow_change == 0:
        overflow_text = "leaves overflow unchanged"
    elif overflow_change < 0:
        overflow_text = f"cuts overflowing waste by {-overflow_change:.0f}%"
    else:
        overflow_text = f"increases overflowing waste by {overflow_change:.0f}%"

    print(f"  WasteWise adaptive {cost_text} and {overflow_text}.")

    if extra_cost > 0 and overflow_prevented > 0:
        cost_per_litre = extra_cost / overflow_prevented
        print(f"  Each litre of overflow prevented costs about CAD {cost_per_litre:.2f}.")
    elif extra_cost <= 0 and overflow_prevented > 0:
        print("  It prevents overflow and costs no more.")

    if "Estimated tailpipe CO₂" in metrics:
        _, fixed_co2, adaptive_co2, _ = metrics["Estimated tailpipe CO₂"]
        co2_per_week = (adaptive_co2 - fixed_co2) / weeks
        if co2_per_week > 0:
            print(f"  Trade-off: tailpipe CO₂ rises by {co2_per_week:,.1f} kg per week.")
        elif co2_per_week < 0:
            print(f"  Tailpipe CO₂ falls by {-co2_per_week:,.1f} kg per week.")

    yearly_cost = cost_per_week * 52
    yearly_overflow = overflow_prevented / weeks * 52
    if yearly_cost >= 0:
        cost_year_text = f"CAD {yearly_cost:,.0f} more operating cost"
    else:
        cost_year_text = f"CAD {-yearly_cost:,.0f} less operating cost"
    if yearly_overflow >= 0:
        overflow_year_text = f"{yearly_overflow:,.0f} L of overflow prevented"
    else:
        overflow_year_text = f"{-yearly_overflow:,.0f} L more overflow"
    print(f"  Simple 52-week projection: {cost_year_text}, {overflow_year_text}.")

    print()
    print("All figures are simulated. A real pilot needs measured fill levels and actual route costs.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
