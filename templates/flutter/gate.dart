/// Decides when an interstitial may be shown.
/// AdMob policy: at most one per two user actions, and never right at app launch.
/// The interval therefore also counts from app start.
class AdGate {
  AdGate({
    required int everyActions,
    required int minIntervalSeconds,
    DateTime Function()? now,
  }) : _every = everyActions < 2 ? 2 : everyActions,
       _interval = Duration(seconds: minIntervalSeconds < 0 ? 0 : minIntervalSeconds),
       _now = now ?? DateTime.now {
    _last = _now();
  }

  final int _every;
  final Duration _interval;
  final DateTime Function() _now;
  late DateTime _last;
  int _actions = 0;

  /// Counts one user action and says whether an ad is allowed at this point.
  bool action() {
    _actions++;
    return _actions >= _every && _now().difference(_last) >= _interval;
  }

  /// Call when an ad was really shown.
  void shown() {
    _actions = 0;
    _last = _now();
  }
}
