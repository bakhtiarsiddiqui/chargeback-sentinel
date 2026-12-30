#include "Decoder.h"
#include "whisper.h"
#include <cstring>
#include <string>

// The Swift decoder queue owns this context. Neither audio nor recognized text is logged.
extern "C" void *tom_open(const char *model) {
    whisper_log_set([](enum ggml_log_level, const char *, void *) {}, nullptr);
    auto options = whisper_context_default_params();
    options.use_gpu = false;
    return whisper_init_from_file_with_params(model, options);
}

extern "C" void tom_close(void *engine) {
    if (engine) whisper_free(static_cast<whisper_context *>(engine));
}

extern "C" int32_t tom_decode(void *engine, const float *samples, int32_t count,
                              char *dest, int32_t capacity) {
    if (!engine || !samples || count < 1 || !dest || capacity < 2) return -1;
    auto *ctx = static_cast<whisper_context *>(engine);
    auto p = whisper_full_default_params(WHISPER_SAMPLING_GREEDY);
    p.n_threads = 3;
    p.greedy.best_of = 1;
    p.language = "en";
    p.no_context = true;
    p.no_timestamps = true;
    p.single_segment = true;
    p.print_progress = p.print_realtime = p.print_timestamps = false;
    p.suppress_nst = true;
    p.temperature_inc = 0;
    if (whisper_full(ctx, p, samples, count)) return -1;
    std::string result;
    for (int i = 0; i < whisper_full_n_segments(ctx); ++i) {
        if (whisper_full_get_segment_no_speech_prob(ctx, i) > 0.75f) continue;
        result += whisper_full_get_segment_text(ctx, i);
    }
    if (result.size() >= static_cast<size_t>(capacity)) return -1;
    std::memcpy(dest, result.c_str(), result.size() + 1);
    return static_cast<int32_t>(result.size());
}
