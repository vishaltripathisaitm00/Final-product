#include <stdio.h>
#include <stdlib.h>
#include "../../bindings/c/veclite.h"

int main() {
    const char* db_path = "example_c.vec";

    // Open the database
    void* db = veclite_open(db_path);
    if (!db) {
        fprintf(stderr, "Failed to open database.\n");
        return 1;
    }

    // Insert a vector
    float vec[] = {0.1f, 0.5f, 0.8f};
    size_t dim = sizeof(vec) / sizeof(vec[0]);
    int status = veclite_insert(db, "doc_1", vec, dim);
    if (status != 0) {
        fprintf(stderr, "Failed to insert vector.\n");
        veclite_close(db);
        return 1;
    }
    printf("Successfully inserted vector for doc_1.\n");

    // Search the vector
    char* results = veclite_search(db, vec, dim, 5);
    if (results) {
        printf("Search results:\n");
        printf(" - %s\n", results);
        veclite_free_string(results);
    } else {
        printf("Search returned no results.\n");
    }

    // Close the database
    veclite_close(db);
    return 0;
}
