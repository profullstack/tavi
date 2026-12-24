Tavi 0.4.2 cookbook programs

Use the latest installer at https://tavi.pit.world/#start and open the recipes folder in your terminal. Each a file starts a recipe and b is the worked exercise.

tavi run 01a.tavi
tavi run 19a.tavi --input-file 19a.in

The .in files preserve trailing whitespace and binary bytes. Compare your results with the matching .out file. Recipes 121 to 132 use the full language. Run tavi test 126a.tavi for the property tests.

Recipes 97 to 104 use the native HQTUI renderer. Type tavi -m hqtui for the demo. Run tavi run 99a.tavi for a custom prompt, or tavi build 104b.tavi to distribute a native dashboard. The frame widths in .out are captured from redirected output.
