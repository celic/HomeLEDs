/*
 * Runs FPP's WLED effects in a browser. The strip and pixel code below is
 * copied from FPP 10.6 src/overlays/wled/wled.cpp (LGPL v2.1); only the clock,
 * the pixel buffer and the exported functions at the end are new.
 */
#include <cmath>
#include <cstring>
#include <vector>
#include <array>
#include <string>
#include <algorithm>
#include <time.h>
#include "wled.h"
#include "PolarBufferMap.h"
static double clk=1000; 
long long GetMonotonicTimeMS(void){return (long long)clk;}
long long GetMonotonicTimeMicros(void){return (long long)(clk*1000);}
class PixelOverlayModel{public:int w,h;std::vector<uint8_t>d;
 PixelOverlayModel(int a,int b):w(a),h(b),d(a*b*3){}
 int getWidth()const{return w;} int getHeight()const{return h;} int getBytesPerPixel()const{return 3;}
 const PolarBufferMap* getPolarMap(...){return nullptr;}
 const PolarBufferMap* getPolarBufferMap(...){return nullptr;}
 void getOverlayPixelValue(int x,int y,int&r,int&g,int&b,int&k){auto p=&d[(y*w+x)*3];r=p[0];g=p[1];b=p[2];k=0;}
 void setOverlayPixelValue(int x,int y,int r,int g,int b,int k=0){if(x<0||y<0||x>=w||y>=h)return;auto p=&d[(y*w+x)*3];p[0]=r;p[1]=g;p[2]=b;}
};
uint8_t blendingStyle = 0; // effect blending/transitionig style

time_t localTime = time(nullptr);
uint8_t randomPaletteChangeTime = 0;
bool stateChanged = false;
byte lastRandomIndex = 0;
char* ledmapNames[WLED_MAX_LEDMAPS] = { nullptr };
uint16_t ledMaps = 0xFFFF;
std::vector<BusConfig> busConfigs;
uint8_t errorFlag = 0;

uint8_t briS = (128);      // default brightness
uint8_t bri = (briS);      // global brightness (set)
uint8_t briOld = (0);      // global brightness while in transition loop (previous iteration)
uint8_t briT = (0);        // global brightness during transition
uint8_t briLast = (128);   // brightness before turned off. Used for toggle function
uint8_t whiteLast = (128); // white channel before turned off. Used for toggle function in ir.cpp

bool useHarmonicRandomPalette = true;
bool useGlobalLedBuffer = false;
uint8_t realtimeMode = 0;
bool realtimeRespectLedMaps = true;

char settingsPIN[5] = ""; // PIN for settings pages
bool correctPIN = 0;
unsigned long lastEditTime = 0;

FakeFL FastLED;
Bus BusManager::bus;
WLEDFileSystem WLED_FS;

int hour(time_t t) {
    struct tm tm;
    localtime_r(&t, &tm);
    return tm.tm_hour;
}
int minute(time_t t) {
    struct tm tm;
    localtime_r(&t, &tm);
    return tm.tm_min;
}
int second(time_t t) {
    struct tm tm;
    localtime_r(&t, &tm);
    return tm.tm_sec;
}
int day(time_t t) {
    struct tm tm;
    localtime_r(&t, &tm);
    return tm.tm_mday;
}
// TimeLib semantics, which the WLED effects were written against: month()
// is 1-12, year() the full year, weekday() 1-7 with Sunday = 1. These
// returned tm_mon and tm_year as-is, so January printed "Err" and #YYYY "126".
int month(time_t t) {
    struct tm tm;
    localtime_r(&t, &tm);
    return tm.tm_mon + 1;
}
int year(time_t t) {
    struct tm tm;
    localtime_r(&t, &tm);
    return tm.tm_year + 1900;
}
int weekday(time_t t) {
    struct tm tm;
    localtime_r(&t, &tm);
    return tm.tm_wday + 1;
}
static const char* monthShortNames_P[] = { "Err", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec" };
static const char* monthNames_P[] = { "Err", "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December" };
// Index 0 is "Err"; anything outside the table maps there too rather than
// handing sprintf a pointer from past the end of the array.
const char* monthStr(uint8_t m) {
    return monthNames_P[m <= 12 ? m : 0];
}
const char* monthShortStr(uint8_t m) {
    return monthShortNames_P[m <= 12 ? m : 0];
}

static const char* datStrShort_P[] = { "Err", "Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat" };
static const char* datStr_P[] = { "Err", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday" };
const char* dayStr(uint8_t day) {
    return datStr_P[day <= 7 ? day : 0];
}
const char* dayShortStr(uint8_t day) {
    return datStrShort_P[day <= 7 ? day : 0];
}

uint16_t XY(uint8_t x, uint8_t y) {
    return x;
}
uint32_t get_millisecond_timer() {
    return GetMonotonicTimeMS();
}

WS2812FXExt::WS2812FXExt() :
    WS2812FX() {
    pushCurrent(this);
    finalizeInit();
    popCurrent();
}
WS2812FXExt::WS2812FXExt(PixelOverlayModel* m, int map, int b,
                         uint8_t mode, uint8_t s, uint8_t i, uint8_t pal,
                         uint32_t c1, uint32_t c2, uint32_t c3,
                         uint8_t custom1, uint8_t custom2, uint8_t custom3,
                         int check1, int check2, int check3,
                         const std::string& text,
                         const PolarMode polarMode) :
    WS2812FX(), model(m), mapping(map), brightness(b) {
    WS2812FXExt::pushCurrent(this);

    // A Radial/Angular mapping asks the model for a polar view of its buffer.
    // It can decline -- no xLights layout on this player, this model missing
    // from it, too little geometry -- and then this behaves as Horizontal,
    // which is what an unrecognised mapping has always done.
    if (polarMode != PolarMode::None) {
        polar = m->getPolarMap(polarMode);
        if (polar == nullptr) {
            mapping = 0;
        }
    }
    Panel p;
    int segW, segH;
    if (polar) {
        // The segment IS the polar buffer: x = radius, y = angle (or the other
        // way round for the Angular modes). getLength() below must agree with
        // this or effects index past the LUT.
        segW = polar->width;
        segH = polar->height;
    } else if (mapping == 0 || mapping == 2) {
        segW = m->getWidth();
        segH = m->getHeight();
    } else {
        segW = m->getHeight();
        segH = m->getWidth();
    }
    // WLED takes a 1 x N segment as one pixel long; N x 1 is the same to busPixelXY().
    if (segW == 1 && segH > 1) {
        std::swap(segW, segH);
    }
    _segments.push_back(Segment(0, segW, 0, segH));
    p.width = segW;
    p.height = segH;
    isMatrix = segW > 1 && segH > 1;
    _segments[0].setMode(mode, true);
    _segments[0].speed = s;
    _segments[0].intensity = i;
    _segments[0].palette = pal;
    _segments[0].custom1 = custom1;
    _segments[0].custom2 = custom2;
    _segments[0].custom3 = custom3;
    _segments[0].check1 = check1;
    _segments[0].check2 = check2;
    _segments[0].check3 = check3;
    if (text != "") {
        // Not setName(): that caps the name at WLED_MAX_SEGNAME_LEN, and the
        // Scrolling Text effect takes its message from here. malloc, not
        // new[], because ~Segment free()s it.
        _segments[0].name = strdup(text.c_str());
    }
    _segments[0].refreshLightCapabilities();

    _segments[0].setColor(0, c1);
    _segments[0].setColor(1, c2);
    _segments[0].setColor(2, c3);

    um_data.u_size = UDATA_ELEMENTS;
    um_data.u_type = &udata_types[0];
    um_data.u_data = &udata_ptrs[0];
    um_data.u_data[0] = &volumeSmth; //*used (New)
    um_data.u_type[0] = UMT_FLOAT;
    um_data.u_data[1] = &volumeRaw; // used (New)
    um_data.u_type[1] = UMT_UINT16;
    um_data.u_data[2] = &fftResult[0]; //*used (Blurz, DJ Light, Noisemove, GEQ_base, 2D Funky Plank, Akemi)
    um_data.u_type[2] = UMT_BYTE_ARR;
    um_data.u_data[3] = &samplePeak; //*used (Puddlepeak, Ripplepeak, Waterfall)
    um_data.u_type[3] = UMT_BYTE;
    um_data.u_data[4] = &FFT_MajorPeak; //*used (Ripplepeak, Freqmap, Freqmatrix, Freqpixels, Freqwave, Gravfreq, Rocktaves, Waterfall)
    um_data.u_type[4] = UMT_FLOAT;
    um_data.u_data[5] = &my_magnitude; // used (New)
    um_data.u_type[5] = UMT_FLOAT;
    um_data.u_data[6] = &maxVol; // assigned in effect function from UI element!!! (Puddlepeak, Ripplepeak, Waterfall)
    um_data.u_type[6] = UMT_BYTE;
    um_data.u_data[7] = &binNum; // assigned in effect function from UI element!!! (Puddlepeak, Ripplepeak, Waterfall)
    um_data.u_type[7] = UMT_BYTE;

    /*
    micDataReal = 0.0f;
    volumeRaw = 0;
    volumeSmth = 0;
    sampleAgc = 0;
    sampleAvg = 0;
    sampleRaw = 0;
    rawSampleAgc = 0;
    my_magnitude = 0;
    FFT_Magnitude = 0;
    FFT_MajorPeak = 1;
    multAgc = 1;
    // reset FFT data
    memset(fftCalc, 0, sizeof(fftCalc));
    memset(fftAvg, 0, sizeof(fftAvg));
    memset(fftResult, 0, sizeof(fftResult));
    for (int i = (init ? 0 : 1); i < NUM_GEQ_CHANNELS; i += 2)
        fftResult[i] = 16; // make a tiny pattern
    inputLevel = 128;
      autoResetPeak();
    */

    panel.push_back(p);
    // Already current (pushed at the top). This used to push a second time,
    // which made the strip its own parent: the two pops that followed (here
    // and in the caller) left it current on this thread forever, dangling
    // once the effect was deleted, and clearInstance() then looped on it.
    finalizeInit();
    ownMaxWidth = Segment::maxWidth;
    ownMaxHeight = Segment::maxHeight;
    popCurrent();
}

WS2812FXExt::~WS2812FXExt() {
    um_data.u_type = nullptr;
    um_data.u_data = nullptr;
}

thread_local WS2812FXExt* currentStrip = nullptr;
WS2812FXExt* WS2812FXExt::getInstance() {
    WS2812FXExt* cs = currentStrip;
    if (cs == nullptr) {
        cs = new WS2812FXExt();
        currentStrip = cs;
    }
    return cs;
}
void WS2812FXExt::clearInstance() {
    while (currentStrip) {
        WS2812FXExt* e = currentStrip;
        currentStrip = currentStrip->parent;
        delete e;
    }
}

std::recursive_mutex& WS2812FXExt::lock() {
    static std::recursive_mutex m;
    return m;
}

void WS2812FXExt::pushCurrent(WS2812FXExt* e) {
    if (e) {
        e->parent = currentStrip;
        currentStrip = e;
        if (e->ownMaxWidth) {
            // Another strip's construction may have reset the shared matrix
            // geometry since this one was built; setPixelColorXY() indexes
            // with it.
            Segment::maxWidth = e->ownMaxWidth;
            Segment::maxHeight = e->ownMaxHeight;
        }
    } else if (currentStrip) {
        currentStrip = currentStrip->parent;
    }
}
void WS2812FXExt::popCurrent() {
    if (currentStrip) {
        currentStrip = currentStrip->parent;
    }
}

PixelOverlayModel* currentBusModel() {
    return currentStrip ? currentStrip->model : nullptr;
}

// RGBW capability is per-overlay-model, since FPP overlay models can be
// RGB (3bpp) or RGBW (4bpp). Whichever effect happens to be running
// queries the current strip's underlying model to decide.
bool Bus::hasWhite() const {
    auto* m = currentBusModel();
    return m && m->getBytesPerPixel() == 4;
}

// On RGBW models, default to AUTO_BRIGHTER so every existing WLED
// effect benefits from the white channel without needing to know
// about W. Effects that DO write W explicitly (Slow Transition's
// W(SEGCOLOR(0)) reads, future RGBW-aware additions) still work
// because the auto-white pass only fills W when the effect left it
// at zero.
uint8_t Bus::getAutoWhiteMode() const {
    return hasWhite() ? RGBW_MODE_AUTO_BRIGHTER : RGBW_MODE_MANUAL_ONLY;
}

int Bus::getLength() const {
    // Must match the Segment the WS2812FXExt constructor built, or an effect
    // walks off the end of the LUT.
    if (currentStrip->polar) {
        return (int)currentStrip->polar->indexToCell.size();
    }
    if (currentStrip->model) {
        return currentStrip->model->getWidth() * currentStrip->model->getHeight();
    }
    return 1;
}
/*
 * Turn a WLED linear index into a buffer cell of the current model.
 *
 * With a polar mapping this is one LUT lookup -- cheaper than the div/mod pair
 * the ordinary mappings need -- because the ORDER of the LUT already encodes
 * the layout. Returns false for a polar cell no pixel occupies; polar binning
 * is inherently sparse and those cells simply are not painted.
 */
static inline bool busPixelXY(int i, int& x, int& y) {
    int w = currentStrip->model->getWidth();

    if (currentStrip->polar) {
        const PolarBufferMap* pm = currentStrip->polar;
        if (i < 0 || (size_t)i >= pm->indexToCell.size()) {
            return false;
        }
        uint32_t cell = pm->indexToCell[i];
        if (cell == PolarBufferMap::Empty) {
            return false;
        }
        x = cell % w;
        y = cell / w;
        return true;
    }

    int h = currentStrip->model->getHeight();
    int mapping = currentStrip->mapping;
    if (mapping == 1 || mapping == 3) {
        y = i % h;
        x = i / h;
    } else {
        x = i % w;
        y = i / w;
    }

    if (mapping == 2) {
        y = h - y - 1;
    }
    if (mapping == 3) {
        x = w - x - 1;
    }
    return true;
}

uint32_t Bus::getPixelColor(int i) const {
    int x = 0, y = 0;
    if (!busPixelXY(i, x, y)) {
        return 0;
    }

    int r, g, b, wh;
    currentStrip->model->getOverlayPixelValue(x, y, r, g, b, wh);

    // Undo setPixelColor()'s brightness scale, as WLED does, or effects that
    // read pixels back apply it again each frame. Rounded up, so a pixel
    // written back unchanged stores the same value.
    int brightness = currentStrip->brightness;
    if (brightness != 128) {
        if (brightness <= 0) {
            return 0;
        }
        // No divide per pixel: ARMv6 (Pi Zero) and the BBB have none in hardware.
        static thread_local int lutBrightness = -1;
        static thread_local uint8_t lut[256];
        if (lutBrightness != brightness) {
            for (int v = 0; v < 256; v++) {
                lut[v] = std::min((v * 128 + brightness - 1) / brightness, 255);
            }
            lutBrightness = brightness;
        }
        r = lut[r & 0xFF];
        g = lut[g & 0xFF];
        b = lut[b & 0xFF];
        wh = lut[wh & 0xFF];
    }
    return (wh << 24) | (r << 16) | (g << 8) | b;
}
void Bus::setPixelColor(int i, uint32_t c) {
    int x = 0, y = 0;
    if (!busPixelXY(i, x, y)) {
        return;
    }
    int r = R(c);
    int g = G(c);
    int b = B(c);
    int wh = W(c);

    // RGBW auto-white extraction. Almost every WLED effect emits pure
    // RGB and leaves W=0; on RGBW overlay models we synthesize a W
    // value from the RGB so the white channel actually drives the
    // white LED. The bus reports its mode via getAutoWhiteMode():
    //   AUTO_BRIGHTER  - W = min(R,G,B), RGB unchanged (brighter overall)
    //   AUTO_ACCURATE  - W = min(R,G,B), subtract from RGB (color-faithful)
    //   MAX            - W = max(R,G,B), best for white-only LEDs
    //   MANUAL_ONLY    - leave W as-is (effect controls it directly)
    if (wh == 0 && currentStrip->model && currentStrip->model->getBytesPerPixel() == 4) {
        uint8_t aw = BusManager::bus.getAutoWhiteMode();
        int mn = std::min({r, g, b});
        if (aw == RGBW_MODE_AUTO_BRIGHTER) {
            wh = mn;
        } else if (aw == RGBW_MODE_AUTO_ACCURATE) {
            wh = mn;
            r -= mn; g -= mn; b -= mn;
        } else if (aw == RGBW_MODE_MAX) {
            wh = std::max({r, g, b});
        }
    }

    int brightness = currentStrip->brightness;
    r = r * brightness / 128;
    g = g * brightness / 128;
    b = b * brightness / 128;
    wh = wh * brightness / 128;
    currentStrip->model->setOverlayPixelValue(x, y, min(r, 255), min(g, 255), min(b, 255), min(wh, 255));
}

bool UsermodManager::getUMData(um_data_t**,uint8_t){return false;}
typedef enum UM_SoundSimulations {
    UMS_BeatSin = 0,
    UMS_WeWillRockYou,
    UMS_10_13,
    UMS_14_3
} um_soundSimulations_t;
// Sound is not available in a preview, so this is what FPP does when nothing is playing.
um_data_t* WS2812FXExt::getAudioSamples(int simulationId) {
        auto ms = GetMonotonicTimeMS();

        switch (simulationId) {
        default:
        case UMS_BeatSin:
            for (int i = 0; i < 16; i++)
                fftResult[i] = beatsin8_t(120 / (i + 1), 0, 255);
            // fftResult[i] = (beatsin8_t(120, 0, 255) + (256/16 * i)) % 256;
            volumeSmth = fftResult[8];
            break;
        case UMS_WeWillRockYou:
            if (ms % 2000 < 200) {
                volumeSmth = hw_random8();
                for (int i = 0; i < 5; i++)
                    fftResult[i] = hw_random8();
            } else if (ms % 2000 < 400) {
                volumeSmth = 0;
                for (int i = 0; i < 16; i++)
                    fftResult[i] = 0;
            } else if (ms % 2000 < 600) {
                volumeSmth = hw_random8();
                for (int i = 5; i < 11; i++)
                    fftResult[i] = hw_random8();
            } else if (ms % 2000 < 800) {
                volumeSmth = 0;
                for (int i = 0; i < 16; i++)
                    fftResult[i] = 0;
            } else if (ms % 2000 < 1000) {
                volumeSmth = hw_random8();
                for (int i = 11; i < 16; i++)
                    fftResult[i] = hw_random8();
            } else {
                volumeSmth = 0;
                for (int i = 0; i < 16; i++)
                    fftResult[i] = 0;
            }
            break;
        case UMS_10_13:
            for (int i = 0; i < 16; i++)
                fftResult[i] = perlin8(beatsin8_t(90 / (i + 1), 0, 200) * 15 + (ms >> 10), ms >> 3);
            volumeSmth = fftResult[8];
            break;
        case UMS_14_3:
            for (int i = 0; i < 16; i++)
                fftResult[i] = perlin8(beatsin8_t(120 / (i + 1), 10, 30) * 10 + (ms >> 14), ms >> 3);
            volumeSmth = fftResult[8];
            break;
        }

        samplePeak = hw_random8() > 250;
        FFT_MajorPeak = 21 + (volumeSmth * volumeSmth) / 8.0f; // walk thru full range of 21hz...8200hz
        maxVol = 31;                                           // this gets feedback fro UI
        binNum = 8;                                            // this gets feedback fro UI
        volumeRaw = volumeSmth;
        my_magnitude = 10000.0f / 8.0f; // no idea if 10000 is a good value for FFT_Magnitude ???
        if (volumeSmth < 1)
            my_magnitude = 0.001f; // noise gate closed - mute
    return &um_data;
}
um_data_t* simulateSound(uint8_t s) { return strip().getAudioSamples(s); }

static PixelOverlayModel* M = nullptr;
static WS2812FXExt* F = nullptr;
#define EXPORT(n) __attribute__((export_name(n)))
extern "C" {
EXPORT("start") int start(int w, int h, int mode, int bright, int speed, int intensity, int c1, int c2, int c3,
                          int k1, int k2, int k3, int pal, int col1, int col2, int col3) {
    delete F;
    delete M;
    M = new PixelOverlayModel(w, h);
    F = new WS2812FXExt(M, 0, bright, mode, speed, intensity, pal, col1, col2, col3, c1, c2, c3, k1, k2, k3, "", PolarMode::None);
    return (int)(size_t)M->d.data();
}
EXPORT("frame") void frame(double ms) {
    clk = ms;
    WS2812FXExt::pushCurrent(F);
    F->service();
    WS2812FXExt::popCurrent();
}
EXPORT("modes") int modes() { return strip().getModeCount(); }
EXPORT("info") const char* info(int m) { return strip().getModeData(m); }
EXPORT("palettes") const char* palettes() { return JSON_palette_names; }
}
