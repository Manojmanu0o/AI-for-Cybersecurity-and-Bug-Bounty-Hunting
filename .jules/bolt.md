## 2024-04-29 - File I/O Optimization for Large Outputs
**Learning:** Writing raw bytes from `subprocess.check_output` directly to a file is orders of magnitude faster than decoding, splitting into lines, and writing line-by-line, especially for large recon tool outputs.
**Action:** When saving subprocess output directly to a file without modification, write the raw byte string directly rather than iterating over decoded strings.
