/// The bound of a test that waits for a fake `inkctl` to start: wide, since it only turns a hang
/// into a failure. At a load average near 90 a fake took over a minute to start (#148); near 190,
/// with several lanes building, a cancelled pull passed 3 minutes (#326).
public enum LoadedMac {
    public static let minutes = 10
}
