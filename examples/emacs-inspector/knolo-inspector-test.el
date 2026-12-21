;;; knolo-inspector-test.el --- Exercise the Emacs example over stdio -*- lexical-binding: t; -*-

(require 'ert)
(require 'knolo-inspector)

(defconst knolo-inspector--root
  (expand-file-name "../../" (file-name-directory load-file-name)))

(defun knolo-inspector--json (file)
  (with-temp-buffer
    (insert-file-contents file)
    (json-parse-buffer :object-type 'plist)))

(ert-deftest knolo-inspector-round-trip ()
  (let* ((demo (expand-file-name "examples/glama/" knolo-inspector--root))
         (pins (knolo-inspector--json (expand-file-name "pins.json" demo)))
         (root (plist-get pins :stateRoot))
         (server (expand-file-name "packages/mcp/bin/knolo-mcp.mjs"
                                   knolo-inspector--root))
         (dir (make-temp-file "knolo emacs " t))
         (audit (expand-file-name "audit" dir))
         (config (expand-file-name "config.json" dir))
         (mount (append pins (list :id "demo" :path (expand-file-name "demo.v5" demo)
                                   :policyPath (expand-file-name "policy.json" demo)
                                   :agents ["emacs"] :principal "mcp:reader")))
         tools)
    (unwind-protect
        (progn
          (with-temp-file config
            (insert (json-serialize
                     (list :agentId "emacs" :auditDir audit :mounts (vector mount)))))
          (mcp-connect-server
           "knolo" :command "node" :args (list server "--config" config)
           :syncp t :tools-callback
           (lambda (_ items)
             (setq tools (mapcar (lambda (x) (plist-get x :name)) items))))
          (dolist (name '("knolo_status" "knolo_search" "knolo_get" "knolo_verify"))
            (should (member name tools)))
          (let* ((reply (knolo-inspector--call "knolo_verify" '(:imageId "demo")))
                 (check (elt (plist-get reply :results) 0)))
            (should (eq t (plist-get check :valid)))
            (should (equal root (plist-get check :stateRoot)))
            (should (equal (plist-get pins :sha256) (plist-get check :byteSha256))))
          (knolo-inspector-search "demo" "enterprise refunds")
          (let* ((button (button-at (point)))
                 (hit (button-get button 'knolo-hit))
                 (id (button-label button))
                 (receipt (knolo-inspector--json
                           (expand-file-name (concat id ".json") audit))))
            (should (equal id (plist-get receipt :receiptId)))
            (should (equal root (plist-get receipt :stateRoot)))
            (should (equal "enterprise refunds" (plist-get receipt :query)))
            (button-activate button)
            (with-current-buffer "*Knolo evidence*"
              (should buffer-read-only)
              (should (search-forward (plist-get hit :objectId) nil t))
              (should (search-forward root nil t))
              (should (search-forward "within 30 days" nil t)))
            ;; A saved hit must never silently follow a different root.
            (let* ((other (concat "sha256-" (make-string 64 ?0)))
                   (stale (plist-put (copy-sequence hit) :stateRoot other))
                   (err (should-error (knolo-inspector--open stale) :type 'user-error)))
              (should (string-match-p "STATE_ROOT_MISMATCH" (error-message-string err)))))
          ;; These terms occur in separate documents. Both buttons belong to
          ;; the same query receipt but must read different objects.
          (knolo-inspector-search "demo" "knolo refunds")
          (let ((first (button-at (point))))
            (should (string-match-p (regexp-quote "[partial]") (buffer-string)))
            (forward-button 1)
            (let ((second (button-at (point))))
              (should (equal (button-label first) (button-label second)))
              (should-not (equal (plist-get (button-get first 'knolo-hit) :objectId)
                                 (plist-get (button-get second 'knolo-hit) :objectId)))
              (dolist (button (list first second))
                (button-activate button)
                (let ((excerpt (plist-get (button-get button 'knolo-hit) :excerpt)))
                  (with-current-buffer "*Knolo evidence*"
                    (should (string-suffix-p excerpt (buffer-string))))))))
          (knolo-inspector-search "demo" "nonexistentterm")
          (should (string-prefix-p "No matches.\nqr_" (buffer-string))))
      (mcp-stop-server "knolo")
      (delete-directory dir t))))
