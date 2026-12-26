#pragma once
#ifdef __cplusplus
#include <mutex>
namespace std { struct recursive_mutex{void lock(){} void unlock(){} bool try_lock(){return true;}}; struct mutex{void lock(){} void unlock(){} bool try_lock(){return true;}}; }
#endif
typedef unsigned int uint;
