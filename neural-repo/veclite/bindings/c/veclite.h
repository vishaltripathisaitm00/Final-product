#ifndef VECLITE_H
#define VECLITE_H

#include <stddef.h>

#ifdef __cplusplus
extern "C" {
#endif

void* veclite_open(const char* path);
void veclite_close(void* db);
int veclite_insert(void* db, const char* id, const float* vector, size_t dim);
char* veclite_search(void* db, const float* query, size_t dim, size_t k);
void veclite_free_string(char* s);

#ifdef __cplusplus
}
#endif

#endif // VECLITE_H
