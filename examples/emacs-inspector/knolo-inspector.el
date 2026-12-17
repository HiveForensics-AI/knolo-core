;;; knolo-inspector.el --- Inspect pinned Knolo hits in Emacs -*- lexical-binding: t; -*-

(require 'button)
(require 'mcp)
(require 'seq)

(defun knolo-inspector--call (tool args)
  "Call TOOL with ARGS on the running knolo server."
  (let ((connection (gethash "knolo" mcp-server-connections)))
    (unless (and connection (jsonrpc-running-p connection))
      (user-error "Start the knolo server in M-x mcp-hub first"))
    (let ((reply (mcp-call-tool connection tool args)))
      (when (eq t (plist-get reply :isError))
        (user-error "%s: %s" tool
                    (plist-get (elt (plist-get reply :content) 0) :text)))
      (or (plist-get reply :structuredContent)
          (error "%s returned no structured content" tool)))))

(defun knolo-inspector--open (hit)
  "Read HIT at its original state root, even after a mount refresh."
  (let* ((image (plist-get hit :imageId))
         (object (plist-get hit :objectId))
         (root (plist-get hit :stateRoot))
         (data (knolo-inspector--call
                "knolo_get" (list :imageId image :objectId object :stateRoot root
                                  :start (plist-get hit :start) :end (plist-get hit :end)))))
    (unless (and (equal image (plist-get data :imageId))
                 (equal object (plist-get data :objectId))
                 (equal root (plist-get data :stateRoot))
                 (equal (plist-get hit :start) (plist-get data :start))
                 (equal (plist-get hit :end) (plist-get data :end)))
      (error "Knolo returned a different object, state or range"))
    (with-current-buffer (get-buffer-create "*Knolo evidence*")
      (let ((inhibit-read-only t))
        (erase-buffer)
        (insert image "\n" object "\n" root "\n" (plist-get hit :receiptId)
                (format "\nBytes [%d, %d)\n\n" (plist-get data :start) (plist-get data :end))
                (plist-get data :content))
        (goto-char (point-min))
        (special-mode))
      (display-buffer (current-buffer)))))

(defun knolo-inspector-search (image query)
  "Search one mounted IMAGE for QUERY and make each hit inspectable."
  (interactive "sKnolo image ID: \nsQuery: ")
  (let* ((data (knolo-inspector--call
                "knolo_search" (list :imageIds (vector image) :query query :limit 5)))
         (hits (plist-get data :hits)))
    (with-current-buffer (get-buffer-create "*Knolo hits*")
      (let ((inhibit-read-only t))
        (erase-buffer)
        (special-mode)
        (if (length= hits 0)
            (progn
              (insert "No matches.\n")
              (seq-doseq (receipt (plist-get data :receipts))
                (insert (plist-get receipt :receiptId) "\n")))
          (seq-doseq (hit hits)
            (insert (format "[%s] " (plist-get hit :match)))
            (insert-text-button
             (plist-get hit :receiptId)
             'knolo-hit hit 'follow-link t
             'action (lambda (button)
                       (knolo-inspector--open (button-get button 'knolo-hit))))
            (insert "\n" (plist-get hit :excerpt) "\n\n")))
        (goto-char (point-min))
        (when (> (length hits) 0) (forward-button 1))))
    (pop-to-buffer "*Knolo hits*")))

(provide 'knolo-inspector)
;;; knolo-inspector.el ends here
