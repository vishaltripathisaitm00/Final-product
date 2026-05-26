# ======================================================================== #
#                                                                          #
#                                                                          #
#                                                                          #
# Unless required by applicable law or agreed to in writing, software      #
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied. #
# ======================================================================== #

project(GPU_Development_Tools)
cmake_minimum_required(VERSION 3.5)

set(CMAKE_CXX_STANDARD 11)

include_directories(${CMAKE_CURRENT_SOURCE_DIR})

add_library(gdt 
  cmake/configure_build_type.cmake
  cmake/configure_optix.cmake
  cmake/FindOptiX.cmake
  
  gdt/gdt.h
  gdt/math/LinearSpace.h
  gdt/math/AffineSpace.h
  
  gdt/gdt.cpp
  )

