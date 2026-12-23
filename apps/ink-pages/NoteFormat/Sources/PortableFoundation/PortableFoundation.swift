// Foundation, as each system has it: macOS and Linux the whole, WebAssembly its small part and what
// FoundationGaps adds, since the whole one alone makes a file of 54 MB (#969).
#if os(WASI)
    @_exported import FoundationEssentials
    @_exported import FoundationGaps
    @_exported import WASILibc
#else
    @_exported import Foundation
#endif
