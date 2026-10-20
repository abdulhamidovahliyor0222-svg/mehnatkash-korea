#!/usr/bin/env python3
import json, os
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sql = open(os.path.join(R, "schema.sql")).read()
open(os.path.join(R, "src/schema.js"), "w").write("// Generated from schema.sql by scripts/build_schema.py\nexport const SCHEMA = " + json.dumps(sql, ensure_ascii=False) + ";\n")
