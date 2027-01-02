Output "case-timeline-demo.mp4"
Set FontSize 18
Set Width 1440
Set Height 810
Set Padding 22
Set FontFamily "JetBrains Mono"
Set TypingSpeed 18ms
Set Framerate 24
Set Shell "bash"

Type "npm run build --workspace @knolo/case-timeline >/dev/null"
Enter
Sleep 1s
Type "rm -rf ./case-timeline-demo ./fixtures ./page1-1.png"
Enter
Type "clear"
Enter
Sleep 400ms

Type "echo 'Knolo Case Timeline prototype'"
Enter
Type "echo 'Local PDF ingest, cited transactions, offline verification.'"
Enter
Sleep 2s

Type "echo '1. Synthetic statement fixtures'"
Enter
Type "node packages/case-timeline/bin/knolo-case-timeline.mjs demo --out ./case-timeline-demo >/dev/null"
Enter
Sleep 1s
Type "ls -l case-timeline-demo/fixtures"
Enter
Sleep 2s
Type "pdftoppm -png -r 140 -f 1 -l 1 case-timeline-demo/fixtures/riverbend-january.pdf page1"
Enter
Type "echo 'Rendered page 1. Print the same page as text:'"
Enter
Type "pdftotext -layout -f 1 -l 1 case-timeline-demo/fixtures/riverbend-january.pdf -"
Enter
Sleep 5s

Type "echo '2. Cited timeline'"
Enter
Type "node examples/case-timeline/demo/print-table.mjs"
Enter
Sleep 8s

Type "echo '3. Follow one citation'"
Enter
Type "node examples/case-timeline/demo/follow-cite.mjs"
Enter
Sleep 8s

Type "echo '4. Gap flags'"
Enter
Type "node examples/case-timeline/demo/print-gaps.mjs"
Enter
Sleep 6s

Type "echo '5. Verify the export'"
Enter
Type "node examples/case-timeline/demo/verify-clear.mjs"
Enter
Sleep 3s

Type "echo '6. Tamper with one amount, then verify again'"
Enter
Type "node examples/case-timeline/demo/tamper.mjs"
Enter
Type "node examples/case-timeline/demo/verify-clear.mjs || true"
Enter
Sleep 4s

Type "echo 'A receipt proves integrity, not truth.'"
Enter
Sleep 4s
