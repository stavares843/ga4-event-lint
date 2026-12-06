import Foundation

/// Which collection path the event goes through. The limits and reserved names differ between them.
public enum AnalyticsProfile: String, CaseIterable, Sendable {
    case firebase
    case gtag
    case measurementProtocol = "measurement-protocol"
}

/// One reason GA4 would drop, reject or truncate the data, or a value that looks like personal data.
public struct AnalyticsProblem: Equatable, CustomStringConvertible, Sendable {
    public let rule: String
    public let path: String
    public let message: String
    public let docs: String

    public var description: String { "\(rule)  \(path)  \(message)  (\(docs))" }
}

public enum AnalyticsEventValidator {
    /// Problems with one event. Paths are `name`, `params` and `params.<key>`.
    public static func validate(
        name: String,
        parameters: [String: Any] = [:],
        profile: AnalyticsProfile = .firebase,
        checkPersonalData: Bool = true
    ) -> [AnalyticsProblem] {
        var run = Run(profile: profile, checkPersonalData: checkPersonalData)
        run.checkName(kind: "event", label: "event name", name: name, path: "name")
        let keys = parameters.keys.sorted()
        if let max = run.rule("param-count")?["max"] as? Int, keys.count > max {
            run.report("param-count", "params", "event \"\(name)\" has \(keys.count) parameters, the limit is \(max)")
        }
        for key in keys {
            let path = "params.\(key)"
            run.checkName(kind: "param", label: "parameter name", name: key, path: path)
            run.checkValue(rule: "param-value-length", name: key, value: parameters[key], path: path)
        }
        return run.problems
    }

    /// Problems with one user property. The path is `userProperties.<name>`.
    public static func validateUserProperty(
        name: String,
        value: String?,
        profile: AnalyticsProfile = .firebase,
        checkPersonalData: Bool = true
    ) -> [AnalyticsProblem] {
        var run = Run(profile: profile, checkPersonalData: checkPersonalData)
        let path = "userProperties.\(name)"
        run.checkName(kind: "user-property", label: "user property name", name: name, path: path)
        run.checkValue(rule: "user-property-value-length", name: name, value: value, path: path)
        return run.problems
    }

    /// The parsed rules file shared with the npm package.
    public static let rules: [String: Any] = {
        guard let url = Bundle.module.url(forResource: "ga4-rules", withExtension: "json"),
              let data = try? Data(contentsOf: url),
              let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
        else { fatalError("GA4EventLint: ga4-rules.json is missing from the bundle") }
        return object
    }()
}

private struct Run {
    let rules: [String: Any]
    let docs: [String: String]
    let personalData: [String: Any]
    let checkPersonalData: Bool
    var problems: [AnalyticsProblem] = []

    init(profile: AnalyticsProfile, checkPersonalData: Bool) {
        let all = AnalyticsEventValidator.rules
        let profiles = all["profiles"] as? [String: Any]
        let entry = profiles?[profile.rawValue] as? [String: Any]
        rules = entry?["rules"] as? [String: Any] ?? [:]
        docs = all["docs"] as? [String: String] ?? [:]
        personalData = all["personalData"] as? [String: Any] ?? [:]
        self.checkPersonalData = checkPersonalData
    }

    func rule(_ id: String) -> [String: Any]? { rules[id] as? [String: Any] }

    mutating func report(_ rule: String, _ path: String, _ message: String, docsKey: String? = nil) {
        let key = docsKey ?? (self.rule(rule)?["docs"] as? String) ?? ""
        problems.append(AnalyticsProblem(rule: rule, path: path, message: message, docs: docs[key] ?? key))
    }

    mutating func checkName(kind: String, label: String, name: String, path: String) {
        let count = name.unicodeScalars.count
        if let max = rule("\(kind)-name-length")?["max"] as? Int, count > max {
            report("\(kind)-name-length", path, "\(label) \"\(name)\" is \(count) characters, the limit is \(max)")
        }
        if let charsetName = rule("\(kind)-name-format")?["charset"] as? String,
           let charsets = AnalyticsEventValidator.rules["charsets"] as? [String: [String: String]],
           let charset = charsets[charsetName] {
            let id = "\(kind)-name-format"
            let letters = charset["label"] ?? "letters"
            if name.isEmpty {
                report(id, path, "\(label) is empty")
            } else if !matches(charset["start"] ?? "", name) {
                report(id, path, "\(label) \"\(name)\" must start with one of the \(letters)")
            } else if !matches(charset["body"] ?? "", name) {
                report(id, path, "\(label) \"\(name)\" may only contain \(letters), digits and underscores")
            }
        }
        if let names = rule("\(kind)-name-reserved")?["names"] as? [String], names.contains(name) {
            report("\(kind)-name-reserved", path, "\"\(name)\" is a reserved \(label)")
        }
        if let prefixes = rule("\(kind)-name-reserved-prefix")?["prefixes"] as? [String],
           let prefix = prefixes.first(where: { name.hasPrefix($0) }) {
            report("\(kind)-name-reserved-prefix", path, "\(label) \"\(name)\" starts with the reserved prefix \"\(prefix)\"")
        }
        if kind != "event", checkPersonalData,
           let spec = personalData["pii-name"] as? [String: Any],
           let terms = spec["terms"] as? [String] {
            let lower = name.lowercased()
            let hit = terms.first { term in
                lower == term || lower.hasPrefix(term + "_") || lower.hasSuffix("_" + term) || lower.contains("_" + term + "_")
            }
            if let term = hit {
                report("pii-name", path, "\(label) \"\(name)\" looks like personal data (\"\(term)\")", docsKey: spec["docs"] as? String)
            }
        }
    }

    mutating func checkValue(rule id: String, name: String, value: Any?, path: String) {
        guard let string = value as? String else { return }
        let spec = rule(id)
        let overrides = spec?["overrides"] as? [String: Int]
        let count = string.unicodeScalars.count
        if let max = overrides?[name] ?? spec?["max"] as? Int, count > max {
            report(id, path, "value of \"\(name)\" is \(count) characters, the limit is \(max); it is truncated")
        }
        guard checkPersonalData,
              let pii = personalData["pii-value"] as? [String: Any],
              let patterns = pii["patterns"] as? [String: String] else { return }
        let trimmed = string.trimmingCharacters(in: .whitespacesAndNewlines)
        if let kind = patterns.keys.sorted().first(where: { matches(patterns[$0] ?? "", trimmed) }) {
            report("pii-value", path, "value of \"\(name)\" looks like \(kind)", docsKey: pii["docs"] as? String)
        }
    }

    private func matches(_ pattern: String, _ text: String) -> Bool {
        // ICU's `$` also matches before a final newline; JavaScript's does not.
        let anchored = pattern.hasSuffix("$") ? String(pattern.dropLast()) + "\\z" : pattern
        guard let regex = try? NSRegularExpression(pattern: anchored) else { return false }
        let range = NSRange(text.startIndex..., in: text)
        return regex.firstMatch(in: text, range: range) != nil
    }
}
