cmake_minimum_required(VERSION 3.18)
project(tavi C)
add_library(tavi SHARED bridge.c kernel.c)
target_compile_options(tavi PRIVATE -O3 -ffp-contract=off)
