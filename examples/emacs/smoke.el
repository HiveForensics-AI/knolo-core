;;; smoke.el --- Offline Knolo integration checks -*- lexical-binding: t; -*-

(require 'ert)
(require 'json)
(require 'mcp-hub)
(require 'knolo-emacs)
(require 'org)

(ert-deftest knolo-org-rejects-invalid-capture ()
  (with-temp-buffer
    (org-mode)
    (insert "* Note\n")
    (goto-char (point-min))
    (dolist (id '("qr_short" "qr_AAAAAAAAAAAAAAAAAAAAAAAA"
                  "qr_0123456789abcdef01234567\n:OTHER: value"))
      (should-error (knolo-emacs-org-receipt id) :type 'user-error))
    (forward-line)
    (should-error (knolo-emacs-org-receipt "qr_0123456789abcdef01234567")
                  :type 'user-error)
    (should (equal (buffer-string) "* Note\n"))))

(defconst knolo-test-examples
  (expand-file-name "../" (file-name-directory load-file-name)))

(ert-deftest knolo-rejects-invalid-paths ()
  (dolist (path '("relative.json" "/ssh:example.invalid:/tmp/config.json"))
    (should-error (knolo-emacs-server path) :type 'user-error))
  (let ((dir (make-temp-file "knolo-invalid-" t)))
    (unwind-protect
        (should-error (knolo-emacs-server (expand-file-name "missing" dir))
                      :type 'user-error)
      (delete-directory dir))))

(ert-deftest knolo-stdio-receipt ()
  (let* ((mcp-server-connections (make-hash-table :test #'equal))
         (demo (expand-file-name "glama/" knolo-test-examples))
         (pins (with-temp-buffer
                 (insert-file-contents (expand-file-name "pins.json" demo))
                 (json-parse-buffer :object-type 'plist)))
         (dir (make-temp-file "knolo emacs " t))
         (config (expand-file-name "test config.json" dir))
         (audit (expand-file-name "audit" dir))
         (server (or (getenv "KNOLO_MCP_ENTRY")
                     (expand-file-name "../packages/mcp/bin/knolo-mcp.mjs"
                                       knolo-test-examples))))
    (unwind-protect
        (progn
          (make-directory audit)
          (with-temp-file config
            (insert (json-serialize
                     (list :agentId "emacs" :auditDir audit
                           :mounts (vector
                                    (list :id "demo" :agents ["emacs"]
                                          :principal "mcp:reader"
                                          :path (expand-file-name "demo.v5" demo)
                                          :policyPath (expand-file-name "policy.json" demo)
                                          :sha256 (plist-get pins :sha256)
                                          :stateRoot (plist-get pins :stateRoot)))))))
          (let ((entry (knolo-emacs-server config server)))
            (should (equal (plist-get (cdr entry) :args)
                           (list server "--config" config)))
            (apply #'mcp-connect-server (car entry) :syncp t (cdr entry)))
          (let* ((conn (gethash "knolo" mcp-server-connections))
                 (tools (plist-get (jsonrpc-request conn :tools/list (make-hash-table)) :tools)))
            (dolist (name '("knolo_status" "knolo_search" "knolo_get" "knolo_verify"))
              (should (seq-find (lambda (tool) (equal name (plist-get tool :name))) tools)))
            (let* ((result (mcp-call-tool conn "knolo_search"
                                         '(:imageId "demo" :query "refunds" :limit 3)))
                   (body (plist-get result :structuredContent))
                   (hit (elt (plist-get body :hits) 0))
                   (receipt (elt (plist-get body :receipts) 0))
                   (id (plist-get receipt :receiptId)))
              (should-not (eq t (plist-get result :isError)))
              (should (string-match-p "Annual enterprise refunds" (plist-get hit :excerpt)))
              (should (string-match-p "\\`qr_[a-f0-9]\\{24\\}\\'" id))
              (should (file-regular-p
                       (expand-file-name (concat id ".json") audit)))
              (with-temp-buffer
                (org-mode)
                (insert "* Note\n* Other\n")
                (goto-char (point-min))
                (knolo-emacs-org-receipt id)
                (knolo-emacs-org-receipt id)
                (let ((saved (buffer-string)))
                  (erase-buffer)
                  (insert saved))
                (goto-char (point-min))
                (should (equal (org-entry-get nil "KNOLO_RECEIPTS") id))
                (let ((other "qr_0123456789abcdef01234567"))
                  (knolo-emacs-org-receipt other)
                  (let ((ids (org-entry-get-multivalued-property nil "KNOLO_RECEIPTS")))
                    (should (= 2 (length ids)))
                    (should (member id ids))
                    (should (member other ids))))
                (org-next-visible-heading 1)
                (should-not (org-entry-get nil "KNOLO_RECEIPTS"))))))
      (mcp-stop-server "knolo")
      (delete-directory dir t))))

;;; smoke.el ends here
