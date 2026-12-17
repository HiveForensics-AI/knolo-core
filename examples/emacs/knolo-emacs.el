;;; knolo-emacs.el --- A local Knolo server for mcp.el -*- lexical-binding: t; -*-

;;; Commentary:
;; Add the result of `knolo-emacs-server' to `mcp-hub-servers'.
;; Loading this example does not start a process or change your settings.

;;; Code:

(defun knolo-emacs--local-file (path)
  "Require PATH to be an absolute, readable local file."
  (unless (and (file-name-absolute-p path)
               (not (file-remote-p path))
               (file-regular-p path)
               (file-readable-p path))
    (user-error "Expected a readable, absolute local file: %s" path))
  (expand-file-name path))

(defun knolo-emacs-server (config &optional entry)
  "Build an mcp-hub server entry for a pinned Knolo CONFIG file.
Use the installed knolo-mcp executable, or run the local JavaScript
file ENTRY with Node.  Both file arguments must be absolute and local."
  (let* ((path (knolo-emacs--local-file config))
         (program (if entry "node" "knolo-mcp"))
         (command (or (executable-find program)
                      (user-error "Cannot find %s in Emacs exec-path" program))))
    (list "knolo" :command command
          :args (append (when entry (list (knolo-emacs--local-file entry)))
                        (list "--config" path)))))

(provide 'knolo-emacs)
;;; knolo-emacs.el ends here
