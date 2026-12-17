package main

import (
	"bytes"
	"fmt"
	"os"
	"time"
)

func main() {
	b, e := os.ReadFile(os.Args[1])
	if e != nil {
		panic(e)
	}
	words := os.Args[2] == "words"
	for j := 0; j < 14; j++ {
		start := time.Now()
		total := 0
		if words {
			prev := true
			for _, c := range b {
				sep := c == 32 || (c >= 9 && c <= 13)
				if prev && !sep {
					total++
				}
				prev = sep
			}
		} else {
			total = bytes.Count(b, []byte{10})
		}
		fmt.Println(total, time.Since(start).Nanoseconds())
	}
}
