package main

import (
	"fmt"
	"veclite"
)

func main() {
	dbPath := "example_go.vec"

	// Open the database
	db := veclite.Open(dbPath)
	defer db.Close()

	// Insert a vector
	vec := []float32{0.1, 0.5, 0.8}
	db.Insert("doc_1", vec)
	fmt.Println("Successfully inserted vector for doc_1.")

	// Search the vector
	results := db.Search(vec, 5)

	fmt.Println("Search results:")
	fmt.Println(" -", results)
}
