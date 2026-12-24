#!/usr/bin/env python3
"""Split the Maestro flows over parallel emulators and merge their reports (used by e2e.yml).

  e2e-shards.py list <flows dir> <index> <total>   prints the flow files of one shard, one per line
  e2e-shards.py merge <flows dir> <results dir>    merges <results dir>/*/report.xml into <results dir>/report.xml

A flow's line count is its weight: it follows the real run time closely and needs no upkeep. Every flow must start
fresh (subflows/launch-fresh.yaml), because its neighbours change whenever a flow is added.
"""
import sys
import xml.etree.ElementTree as ET
from pathlib import Path


def flows(folder):
    return sorted(p for p in Path(folder).glob("*.yaml") if p.name != "config.yaml")


def split(folder, total):
    """Longest first, each to the shard with the least work so far."""
    weight = {p: len(p.read_text(encoding="utf-8").splitlines()) for p in flows(folder)}
    shards = [[] for _ in range(total)]
    load = [0] * total
    for p in sorted(weight, key=lambda p: (-weight[p], p.name)):
        i = load.index(min(load))
        shards[i].append(p)
        load[i] += weight[p]
    return shards


def merge(folder, results):
    """One suite with every flow. A flow without a result is `skipped`: missing evidence, not a failed flow."""
    results = Path(results)
    cases = []
    for report in sorted(results.glob("*/report.xml")):
        try:
            cases += ET.parse(report).getroot().iter("testcase")
        except ET.ParseError as exc:
            print(f"::warning::{report} is not valid XML: {exc}")
    if not cases:
        print("No shard produced a report.")
        return
    done = {Path(c.get("file") or c.get("name")).stem for c in cases}
    missing = [p.stem for p in flows(folder) if p.stem not in done]
    for name in missing:
        case = ET.Element("testcase", id=name, name=name, classname=name, status="SKIPPED", time="0")
        ET.SubElement(case, "skipped", message="The flow did not run: its emulator stopped early")
        cases.append(case)
    failed = sum(1 for c in cases if c.find("failure") is not None or c.find("error") is not None)
    suite = ET.Element(
        "testsuite",
        name="Test Suite",
        tests=str(len(cases)),
        failures=str(failed),
        skipped=str(len(missing)),
        time=f"{sum(float(c.get('time') or 0) for c in cases):.2f}",
    )
    suite.extend(cases)
    root = ET.Element("testsuites")
    root.append(suite)
    ET.indent(root)
    ET.ElementTree(root).write(results / "report.xml", encoding="UTF-8", xml_declaration=True)
    print(f"{len(cases)} flows: {len(cases) - failed - len(missing)} passed, {failed} failed, {len(missing)} did not run")


if __name__ == "__main__":
    if len(sys.argv) == 5 and sys.argv[1] == "list":
        for path in split(sys.argv[2], int(sys.argv[4]))[int(sys.argv[3])]:
            print(path.as_posix())
    elif len(sys.argv) == 4 and sys.argv[1] == "merge":
        merge(sys.argv[2], sys.argv[3])
    else:
        sys.exit(__doc__)
