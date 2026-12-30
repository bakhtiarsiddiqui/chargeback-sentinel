#pragma once
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif
void *tom_open(const char *model);
void tom_close(void *engine);
int32_t tom_decode(void *engine, const float *samples, int32_t count, char *dest, int32_t capacity);
#ifdef __cplusplus
}
#endif
